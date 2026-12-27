// A browser check of the lab page's consent behaviour, run locally (it needs
// Playwright, Chromium and a local server; CI doesn't run it).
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
// "for this visit only"; that "Turn off and forget" says "Forgotten" only once
// storage reads back empty, and otherwise (removing fails, reading fails, or
// there is no storage) says so, offers "Try again", doesn't reload, and records
// nothing more, and that "Try again" says so if it fails again and forgets once
// removing works; and that the page requests nothing from elsewhere and logs
// no errors.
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
  // Forgetting is announced only once storage reads back empty. Each press is
  // read in the same task, before a reload timer could run. Storage failures
  // are made by replacing Storage's methods in the page, for this test only.
  const pressForget = (p) => p.evaluate((key) => {
    document.getElementById('forget').click();
    const retry = document.getElementById('retryForget');
    let stored;
    try { stored = (window.realGet || Storage.prototype.getItem).call(window.localStorage, key); } catch (_e) { stored = 'unreadable'; }
    return { status: document.getElementById('status').textContent, retryHidden: retry ? retry.hidden : null, stored };
  }, KEY);
  // Reads that survive the page reloading under them (as it does without the fix).
  const safe = (p, fn, arg) => p.evaluate(fn, arg).catch(e => 'error: ' + String(e.message).split('\n')[0]);
  const realStored = (p) => safe(p, key => (window.realGet || Storage.prototype.getItem).call(window.localStorage, key), KEY);
  const loaded = (p) => p.waitForEvent('load', { timeout: 5000 }).then(() => true, () => false);
  const countLoads = (p) => { const n = { loads: 0 }; p.on('load', () => { n.loads += 1; }); return n; };
  // Success: forgotten at once, nothing stored, no "Try again", then the reload.
  const ctx9 = await newContext({ viewport: { width: 390, height: 844 } });
  const s1 = await ctx9.newPage();
  await s1.goto(base); await s1.click('#turnOn'); await s1.click('#voiceList button.voice >> nth=3');
  const s1Load = loaded(s1);
  const s1Now = await pressForget(s1);
  r.forgetOkStatus = s1Now.status; r.forgetOkStoredAtOnce = s1Now.stored; r.forgetOkRetryHidden = s1Now.retryHidden;
  r.forgetOkReloaded = await s1Load;
  r.forgetOkAfterReload = await s1.textContent('#status');
  r.forgetOkStoredAfter = await realStored(s1);
  // Failure: removing throws, so the record stays. The page says so, offers
  // "Try again", doesn't reload, and later presses record nothing.
  const ctx10 = await newContext({ viewport: { width: 390, height: 844 } });
  const x = await ctx10.newPage();
  await x.goto(base); await x.click('#turnOn'); await x.click('#voiceList button.voice >> nth=3');
  const kept = await x.evaluate(key => localStorage.getItem(key), KEY);
  const xn = countLoads(x);
  await x.evaluate(() => { window.realRemove = Storage.prototype.removeItem; Storage.prototype.removeItem = function () { throw new Error('test only'); }; });
  const xNow = await pressForget(x);
  r.keptStatus = xNow.status.startsWith("Not forgotten: this browser still holds the layer's data.");
  r.keptRetryShown = xNow.retryHidden === false;
  await x.waitForTimeout(1500); // past the 600 ms a confirmed forget waits before reloading
  r.keptNoReload = xn.loads === 0;
  r.keptExactly = (await realStored(x)) === kept;
  r.keptButtonsHidden = await safe(x, () => ['turnOn', 'forget', 'retryForget'].map(id => String(document.getElementById(id) && document.getElementById(id).hidden)).join(' '));
  r.keptFocus = await safe(x, () => document.activeElement.id);
  await x.click('#voiceList button.voice >> nth=5', { timeout: 3000 }).catch(() => {});
  await safe(x, () => { document.getElementById('turnOn').click(); document.getElementById('useCode').click(); });
  r.keptAfterLaterPresses = (await realStored(x)) === kept;
  // "Try again" while removing still fails: it says so, and still no reload.
  await x.click('#retryForget', { timeout: 3000 }).catch(() => {});
  r.retryAgainStatus = String(await safe(x, () => document.getElementById('status').textContent)).startsWith('Tried again. Not forgotten:');
  await x.waitForTimeout(800);
  r.retryAgainNoReload = xn.loads === 0 && (await realStored(x)) === kept;
  // "Try again" once removing works: forgotten, the reload, and a later click recreates nothing.
  await safe(x, () => { Storage.prototype.removeItem = window.realRemove; });
  const xLoad = loaded(x);
  const xRetry = await safe(x, key => {
    document.getElementById('retryForget').click();
    return { status: document.getElementById('status').textContent, stored: localStorage.getItem(key) };
  }, KEY);
  r.retryOkStatus = xRetry && xRetry.status; r.retryOkStoredAtOnce = xRetry && xRetry.stored;
  r.retryOkReloaded = await xLoad;
  r.retryOkAfterReload = await safe(x, () => document.getElementById('status').textContent);
  await x.click('#voiceList button.voice >> nth=2', { timeout: 3000 }).catch(() => {});
  r.retryOkLaterClickStored = await realStored(x);
  // Failure: removing works but reading back throws, so absence isn't confirmed.
  // A later click mustn't write the record back.
  const ctx11 = await newContext({ viewport: { width: 390, height: 844 } });
  const y = await ctx11.newPage();
  await y.goto(base); await y.click('#turnOn'); await y.click('#voiceList button.voice >> nth=3');
  const yn = countLoads(y);
  await y.evaluate(() => { window.realGet = Storage.prototype.getItem; Storage.prototype.getItem = function () { throw new Error('test only'); }; });
  const yNow = await pressForget(y);
  r.unreadStatus = yNow.status.startsWith("Not confirmed: the page couldn't read this browser's storage");
  r.unreadRetryShown = yNow.retryHidden === false;
  await y.waitForTimeout(1500);
  r.unreadNoReload = yn.loads === 0;
  await y.click('#voiceList button.voice >> nth=6', { timeout: 3000 }).catch(() => {});
  r.unreadLaterClickStored = await realStored(y);
  // Failure: no storage at all (reaching it throws). The layer ran for this
  // visit only, but the page can't confirm that, so it says so.
  const ctx12 = await newContext({ viewport: { width: 390, height: 844 } });
  await ctx12.addInitScript(() => { Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('test only'); } }); });
  const z = await ctx12.newPage();
  await z.goto(base); await z.click('#turnOn');
  r.noStoreOnStatus = await z.textContent('#status');
  const zn = countLoads(z);
  const zNow = await pressForget(z);
  r.noStoreStatus = zNow.status.startsWith("Not confirmed: the page couldn't read this browser's storage");
  r.noStoreRetryShown = zNow.retryHidden === false;
  await z.waitForTimeout(1500);
  r.noStoreNoReload = zn.loads === 0;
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
    forgetOkStatus: "Forgotten. Nothing is stored.", forgetOkStoredAtOnce: null, forgetOkRetryHidden: true,
    forgetOkReloaded: true, forgetOkAfterReload: "Off. Nothing is stored.", forgetOkStoredAfter: null,
    keptStatus: true, keptRetryShown: true, keptNoReload: true, keptExactly: true,
    keptButtonsHidden: "true true false", keptFocus: "status", keptAfterLaterPresses: true,
    retryAgainStatus: true, retryAgainNoReload: true,
    retryOkStatus: "Forgotten. Nothing is stored.", retryOkStoredAtOnce: null, retryOkReloaded: true,
    retryOkAfterReload: "Off. Nothing is stored.", retryOkLaterClickStored: null,
    unreadStatus: true, unreadRetryShown: true, unreadNoReload: true, unreadLaterClickStored: null,
    noStoreOnStatus: "On, for this visit only: this browser isn't keeping it.",
    noStoreStatus: true, noStoreRetryShown: true, noStoreNoReload: true,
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
