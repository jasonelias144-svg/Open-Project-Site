// A browser check of the lab page's consent behaviour, run locally (it needs
// Playwright and Chromium, which CI doesn't install).
// Usage, from the repository root:
//   python3 -m http.server 8765 --bind 127.0.0.1 &
//   node lab/living-society/tests/browser_check.cjs
// It checks that nothing is stored before "Turn on"; that "none yet" shows
// until the layer has answered a voice in this visit; that the stored view
// shows what storage holds; that a click straight after "Turn off and forget",
// or in another tab, leaves nothing stored; that storage which won't write is
// reported as "for this visit only"; and that the page requests nothing from
// elsewhere and logs no errors.
// CC0. Written by Claude (AI), technical lead.
const { chromium } = require('playwright');
(async () => {
  const base = 'http://127.0.0.1:8765/lab/living-society/';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const off = []; const errs = [];
  ctx.on('request', r => { if (!r.url().startsWith('http://127.0.0.1:8765/')) off.push(r.url()); });
  const KEY = 'open_project_living_society_v1';
  const a = await ctx.newPage(); a.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); a.on('pageerror', e => errs.push(String(e)));
  await a.goto(base);
  const r = {};
  r.storedBefore = await a.evaluate(k => localStorage.getItem(k), KEY);
  await a.click('#turnOn');
  r.nextBeforeVoice = await a.textContent('#nextVoice');
  r.storedViewOn = (await a.textContent('#stored')).slice(0, 30);
  await a.click('#voiceList button.voice >> nth=2');
  r.nextAfterVoice = await a.textContent('#nextVoice');
  await a.reload();
  r.statusAfterReload = await a.textContent('#status');
  r.nextAfterReload = await a.textContent('#nextVoice');
  r.densityAfterReload = await a.textContent('#density');
  const storedView = JSON.parse(await a.textContent('#stored'));
  const storedRaw = JSON.parse(await a.evaluate(k => localStorage.getItem(k), KEY));
  r.storedViewMatchesStorage = JSON.stringify(storedView) === JSON.stringify(storedRaw);
  // Forget, then click a voice in the same task, before the reload happens.
  await Promise.all([a.waitForNavigation(), a.evaluate(() => { document.getElementById('forget').click(); document.querySelectorAll('#voiceList button.voice')[4].click(); document.getElementById('forget').click(); })]);
  r.storedAfterForgetAndClick = await a.evaluate(k => localStorage.getItem(k), KEY);
  r.statusAfterForget = await a.textContent('#status');
  // Two tabs: forget in one, the other stops.
  await a.click('#turnOn');
  const b = await ctx.newPage(); b.on('pageerror', e => errs.push(String(e)));
  await b.goto(base);
  r.tabBStatus = await b.textContent('#status');
  const bReload = b.waitForNavigation();
  await Promise.all([a.waitForNavigation(), a.click('#forget')]);
  await bReload;
  r.tabBAfterForget = await b.textContent('#status');
  await b.click('#voiceList button.voice >> nth=1', { force: true });
  r.storedAfterTabBClick = await a.evaluate(k => localStorage.getItem(k), KEY);
  // Storage that reads but won't write.
  const ctx2 = await browser.newContext();
  await ctx2.addInitScript(() => { Storage.prototype.setItem = function () { throw new Error('blocked'); }; });
  const c = await ctx2.newPage(); c.on('pageerror', e => errs.push(String(e)));
  await c.goto(base); await c.click('#turnOn');
  r.blockedStatus = await c.textContent('#status');
  r.blockedStoredView = await c.textContent('#stored');
  r.overflow = await a.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  r.offSite = off; r.errors = errs;
  console.log(JSON.stringify(r, null, 2));
  const expect = {
    storedBefore: null, nextBeforeVoice: "none yet", nextAfterReload: "none yet",
    densityAfterReload: "none yet", storedViewMatchesStorage: true,
    storedAfterForgetAndClick: null, statusAfterForget: "Off. Nothing is stored.",
    tabBAfterForget: "Off. Nothing is stored.", storedAfterTabBClick: null,
    blockedStatus: "On, for this visit only: this browser isn't keeping it.",
    blockedStoredView: "Nothing is stored in this browser.", overflow: false,
  };
  const bad = Object.entries(expect).filter(([k, v]) => r[k] !== v).map(([k]) => k);
  if (r.offSite.length) bad.push("offSite");
  if (r.errors.length) bad.push("errors");
  if (r.nextAfterVoice === "none yet") bad.push("nextAfterVoice");
  console.log(bad.length ? "FAIL " + bad.join(", ") : "PASS browser check");
  process.exitCode = bad.length ? 1 : 0;
  await browser.close();
})();
