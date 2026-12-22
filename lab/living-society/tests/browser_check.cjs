// A browser check of the lab page's consent behaviour, run locally (it needs
// Playwright and Chromium, which CI doesn't install).
// Usage, from the repository root:
//   python3 -m http.server 8765 --bind 127.0.0.1 &
//   node lab/living-society/tests/browser_check.cjs
// It checks that nothing is stored before "Turn on"; that "none yet" shows
// until the layer has answered a voice in this visit; that the stored view
// shows what storage holds; that a click straight after "Turn off and forget",
// or in another tab, or as a double-click at desktop width, or a double tap or
// a late second tap on a narrow touch screen, leaves nothing stored; that a
// double tap, a second tap 700 ms later, or Enter twice on "Turn on" leaves it
// on; that data left from an earlier visit is shown while off and can be
// forgotten with "Forget it"; that a tab that is off shows what another tab
// stored; that using a code says so beside the button, before and after the
// page reloads, keeps the visitor's place, stays quiet for a late second tap
// and answers a later press; that storage which won't write is reported as
// "for this visit only"; and that the page requests nothing from elsewhere and
// logs no errors.
// Reloads are awaited as 'load' events, since the page marks a reload with
// history.replaceState, which Playwright also counts as a navigation.
// CC0. Written by Claude (AI), technical lead.
const { chromium } = require('playwright');
(async () => {
  const base = 'http://127.0.0.1:8765/lab/living-society/';
  const browser = await chromium.launch();
  const off = []; const errs = [];
  // Every context records outside requests, console errors and uncaught errors.
  const newContext = async (options) => {
    const c = await browser.newContext(options);
    c.on('request', r => { if (!r.url().startsWith('http://127.0.0.1:8765/')) off.push(r.url()); });
    c.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    c.on('weberror', e => errs.push(String(e.error())));
    return c;
  };
  const ctx = await newContext({ viewport: { width: 390, height: 844 } });
  const KEY = 'open_project_living_society_v1';
  const a = await ctx.newPage();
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
  await Promise.all([a.waitForEvent('load'), a.evaluate(() => { document.getElementById('forget').click(); document.querySelectorAll('#voiceList button.voice')[4].click(); document.getElementById('forget').click(); })]);
  r.storedAfterForgetAndClick = await a.evaluate(k => localStorage.getItem(k), KEY);
  r.statusAfterForget = await a.textContent('#status');
  // Two tabs: forget in one, the other stops. "Turn on" waits a moment after a forget.
  await a.waitForTimeout(1600);
  await a.click('#turnOn');
  const b = await ctx.newPage();
  await b.goto(base);
  r.tabBStatus = await b.textContent('#status');
  await a.waitForTimeout(1100); // "forget" ignores taps for a second after "Turn on"
  const bReload = b.waitForEvent('load');
  await Promise.all([a.waitForEvent('load'), a.click('#forget')]);
  await bReload;
  r.tabBAfterForget = await b.textContent('#status');
  await b.click('#voiceList button.voice >> nth=1', { force: true });
  r.storedAfterTabBClick = await a.evaluate(k => localStorage.getItem(k), KEY);
  // Storage that reads but won't write.
  const ctx2 = await newContext();
  await ctx2.addInitScript(() => { Storage.prototype.setItem = function () { throw new Error('blocked'); }; });
  const c = await ctx2.newPage();
  await c.goto(base); await c.click('#turnOn');
  r.blockedStatus = await c.textContent('#status');
  r.blockedStoredView = await c.textContent('#stored');
  // A double-click on "Turn off and forget" at desktop width, where the second
  // click can land on the reloaded page.
  const ctx3 = await newContext({ viewport: { width: 1280, height: 900 } });
  const d = await ctx3.newPage();
  await d.goto(base); await d.click('#turnOn'); await d.waitForTimeout(1100);
  const box = await d.locator('#forget').boundingBox();
  // The first click forgets and reloads; the second click of the double-click
  // then lands, at the same spot, on the reloaded page.
  await Promise.all([d.waitForEvent('load'), d.mouse.click(box.x + 6, box.y + box.height / 2, { clickCount: 1 })]);
  await d.mouse.move(box.x + 6, box.y + box.height / 2);
  await d.mouse.down({ clickCount: 2 }); await d.mouse.up({ clickCount: 2 });
  await d.waitForTimeout(300);
  r.storedAfterDoubleClickForget = await d.evaluate(k => localStorage.getItem(k), KEY);
  // Data left from an earlier visit with the layer off is shown and can be forgotten.
  await d.evaluate(k => localStorage.setItem(k, JSON.stringify({ v: 1, enabled: false })), KEY);
  await d.reload();
  r.leftOverStatus = (await d.textContent('#status')).startsWith('Off. Something is still stored');
  r.leftOverForgetVisible = await d.isVisible('#forget');
  r.leftOverForgetLabel = await d.textContent('#forget');
  await Promise.all([d.waitForEvent('load'), d.click('#forget')]);
  r.storedAfterLeftOverForget = await d.evaluate(k => localStorage.getItem(k), KEY);
  // A double tap on "Turn off and forget" on a narrow touch screen, where the
  // second tap reaches the page with a click count of 1.
  const ctx4 = await newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  const t = await ctx4.newPage();
  await t.goto(base); await t.tap('#turnOn'); await t.waitForTimeout(1100);
  const fb = await t.locator('#forget').boundingBox();
  await t.touchscreen.tap(fb.x + 6, fb.y + fb.height / 2);
  await t.waitForTimeout(120);
  await t.touchscreen.tap(fb.x + 6, fb.y + fb.height / 2).catch(() => {});
  await t.waitForTimeout(1500);
  r.storedAfterDoubleTapForget = await t.evaluate(k => localStorage.getItem(k), KEY);
  // Leftover data is shown while the layer is off.
  await t.evaluate(k => localStorage.setItem(k, JSON.stringify({ v: 1, enabled: false, steps: 3 })), KEY);
  await t.reload();
  r.leftOverShownWhileOff = (await t.isVisible('#responseBox')) && (await t.textContent('#stored')).includes('"steps": 3');
  // A late second tap, after the reload, on a narrow touch screen.
  const ctx5 = await newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  const l = await ctx5.newPage();
  await l.goto(base); await l.tap('#turnOn'); await l.waitForTimeout(1100);
  const lb = await l.locator('#forget').boundingBox();
  await l.touchscreen.tap(lb.x + 6, lb.y + lb.height / 2);
  await l.waitForTimeout(750);
  await l.touchscreen.tap(lb.x + 6, lb.y + lb.height / 2).catch(() => {});
  await l.waitForTimeout(1200);
  r.storedAfterLateTap = await l.evaluate(k => localStorage.getItem(k), KEY);
  r.statusAfterLateTap = await l.textContent('#status');
  r.urlAfterForget = new URL(l.url()).hash;
  await l.waitForTimeout(600);
  r.turnOnWorksLater = await l.tap('#turnOn', { timeout: 3000 }).then(async () => (await l.textContent('#status')).startsWith('On'), () => false);
  // A double tap on "Turn on" leaves it on: both taps where "Turn on" and the
  // "Turn off and forget" that replaces it overlap at 320 px (measured first).
  const ctx6 = await newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  const o = await ctx6.newPage();
  await o.goto(base);
  await o.locator('#turnOn').scrollIntoViewIfNeeded();
  const ob = await o.locator('#turnOn').boundingBox();
  await o.click('#turnOn');
  const of = await o.locator('#forget').boundingBox();
  const ox = [Math.max(ob.x, of.x), Math.min(ob.x + ob.width, of.x + of.width)];
  const oy = [Math.max(ob.y, of.y), Math.min(ob.y + ob.height, of.y + of.height)];
  r.turnOnForgetOverlap = ox[0] < ox[1] && oy[0] < oy[1];
  await o.evaluate(() => localStorage.clear()); await o.reload();
  await o.locator('#turnOn').scrollIntoViewIfNeeded();
  const px = (ox[0] + ox[1]) / 2, py = (oy[0] + oy[1]) / 2;
  await o.touchscreen.tap(px, py);
  await o.waitForTimeout(120);
  await o.touchscreen.tap(px, py);
  await o.waitForTimeout(800);
  r.onAfterDoubleTapTurnOn = (await o.textContent('#status')).startsWith('On');
  // A slower second tap, 700 ms later, leaves it on too.
  await o.evaluate(() => localStorage.clear()); await o.reload();
  await o.locator('#turnOn').scrollIntoViewIfNeeded();
  await o.touchscreen.tap(px, py);
  await o.waitForTimeout(700);
  await o.touchscreen.tap(px, py);
  await o.waitForTimeout(800);
  r.onAfterSlowSecondTap = (await o.textContent('#status')).startsWith('On');
  // From the keyboard: Enter twice on "Turn on" keeps what was there; after a
  // forget, "Turn on" answers the keyboard at once.
  const ctx8 = await newContext({ viewport: { width: 390, height: 844 } });
  const k = await ctx8.newPage();
  await k.goto(base);
  await k.evaluate(key => localStorage.setItem(key, JSON.stringify({ v: 1, enabled: false, steps: 37 })), KEY);
  await k.reload();
  await k.focus('#turnOn');
  await k.keyboard.press('Enter'); await k.waitForTimeout(100); await k.keyboard.press('Enter');
  await k.waitForTimeout(800);
  r.onAfterEnterTwice = (await k.textContent('#status')).startsWith('On');
  r.stepsAfterEnterTwice = JSON.parse(await k.evaluate(key => localStorage.getItem(key), KEY) || '{}').steps;
  await k.keyboard.press('Tab');
  r.tabReachesForget = await k.evaluate(() => document.activeElement.id);
  r.enterOnForgetReloads = await Promise.all([k.waitForEvent('load', { timeout: 3000 }), k.keyboard.press('Enter')])
    .then(() => true, () => false);
  await k.focus('#turnOn'); await k.keyboard.press('Enter');
  r.keyboardOnAfterForget = (await k.textContent('#status')).startsWith('On')
    && await k.evaluate(() => performance.now() < 1500);
  // A tab that is off shows what another tab stored; using a code says so
  // beside the button, before and after the reload, and keeps the visitor's place.
  const ctx7 = await newContext({ viewport: { width: 320, height: 640 } });
  const f1 = await ctx7.newPage();
  const f2 = await ctx7.newPage();
  await f1.goto(base); await f2.goto(base);
  await f1.click('#turnOn'); await f1.click('#voiceList button.voice >> nth=1');
  await f2.waitForTimeout(300);
  r.offTabSeesOtherTab = (await f2.textContent('#status')).startsWith('Off. Something is still stored');
  await f1.click('#makeCode');
  await f1.fill('#codeIn', await f1.inputValue('#codeOut'));
  await f1.locator('#useCode').scrollIntoViewIfNeeded();
  const before = await f1.evaluate(() => window.scrollY);
  const f1Reload = f1.waitForEvent('load');
  await f1.click('#useCode');
  r.statusWhileUsingCode = await f1.textContent('#status');
  r.msgWhileUsingCode = await f1.isVisible('#codeMsg') && await f1.textContent('#codeMsg');
  await f1Reload;
  r.msgAfterUsingCode = await f1.isVisible('#codeMsg') && await f1.textContent('#codeMsg');
  await f1.waitForTimeout(200);
  r.placeKept = before > 0 && Math.abs(await f1.evaluate(() => window.scrollY) - before) < 100;
  r.urlAfterUsingCode = new URL(f1.url()).hash;
  await f1.click('#useCode'); // the box is empty now
  r.msgAfterLatePress = await f1.textContent('#codeMsg');
  // More than 1.5 s after the reload, an empty box gets an answer again.
  await f1.waitForFunction(() => performance.now() > 1700);
  await f1.click('#useCode');
  r.msgAfterSlowPress = await f1.textContent('#codeMsg');
  r.statusAfterUsingCode = await f1.textContent('#status');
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
    storedAfterDoubleClickForget: null, leftOverStatus: true, leftOverForgetVisible: true,
    storedAfterLeftOverForget: null, storedAfterDoubleTapForget: null, leftOverShownWhileOff: true,
    leftOverForgetLabel: "Forget it", storedAfterLateTap: null, statusAfterLateTap: "Off. Nothing is stored.",
    urlAfterForget: "", turnOnWorksLater: true, turnOnForgetOverlap: true, onAfterDoubleTapTurnOn: true, offTabSeesOtherTab: true,
    onAfterSlowSecondTap: true, onAfterEnterTwice: true, stepsAfterEnterTwice: 37, tabReachesForget: "forget", enterOnForgetReloads: true,
    keyboardOnAfterForget: true, msgWhileUsingCode: "The code is saved. Reloading to use it…",
    msgAfterUsingCode: "The code is in use.", placeKept: true, urlAfterUsingCode: "",
    msgAfterLatePress: "The code is in use.", msgAfterSlowPress: "Paste a code first.",
    statusWhileUsingCode: "The code is saved. Reloading to use it…",
    statusAfterUsingCode: "On. What it remembers is kept in this browser only.",
    tabBStatus: "On. What it remembers is kept in this browser only.",
  };
  const bad = Object.entries(expect).filter(([k, v]) => r[k] !== v).map(([k]) => k);
  if (r.offSite.length) bad.push("offSite");
  if (r.errors.length) bad.push("errors");
  if (r.nextAfterVoice === "none yet") bad.push("nextAfterVoice");
  if (!String(r.storedViewOn).startsWith("{")) bad.push("storedViewOn");
  console.log(bad.length ? "FAIL " + bad.join(", ") : "PASS browser check");
  process.exitCode = bad.length ? 1 : 0;
  await browser.close();
})();
