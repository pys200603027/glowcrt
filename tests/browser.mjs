import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
const ext = resolve(process.env.TEST_EXTENSION || "extension");
const drawTimeoutMs = 9000;
const ctx = await chromium.launchPersistentContext("", {
  ...(process.env.RETROCRT_CHROME_BIN
    ? { executablePath: process.env.RETROCRT_CHROME_BIN }
    : { channel: "chromium" }),
  args: ["--enable-unsafe-swiftshader", "--disable-extensions-except=" + ext, "--load-extension=" + ext],
  headless: true,
});
try {
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker", { timeout: 10000 }));
  const prefix = "chrome-extension://" + new URL(worker.url()).host + "/";
  const p = await ctx.newPage();
  p.setDefaultTimeout(9000);
  await p.setViewportSize({ width: 400, height: 580 });
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  await p.goto(prefix + "manager.html");

  const seedPlayback = (bezel) =>
    p.evaluate((bezel) => {
      const a = "original/classic.glslp";
      return chrome.storage.local.set({
        retrocrtLanguage: "zh-CN",
        retrocrtTelevision: {
          ...RetroCrt.televisionDefaults,
          linked: false,
          snow: false,
          osdStation: false,
          osdTransport: false,
          layout: bezel ? "immersive" : "adaptive",
          bezel,
        },
        retrocrtPlaybackPreferences: { strategy: "restore", defaultPresetId: a },
        retrocrtPlaybackMemory: { selectedPresetId: a, enabled: false },
      });
    }, bezel);
  const q = await p.context().newPage();
  q.setDefaultTimeout(drawTimeoutMs);
  q.on("pageerror", (err) => errors.push(err.message));
  await q.setViewportSize({ width: 1280, height: 790 });
  await q.route("https://www.bilibili.com/**", (r) =>
    r.fulfill({
      body: `<meta charset=utf-8><style>body{margin:0;background:#111}.bpx-player-container{position:relative;background:#000}.bpx-player-video-area{width:1280px;height:720px;position:relative}.bpx-player-video-wrap{position:absolute;inset:0}video{width:100%;height:100%;object-fit:contain}.bpx-player-control-top{height:14px}.bpx-player-control-bottom{display:flex;justify-content:end;height:45px}</style><div class=bpx-player-container><div class=bpx-player-video-area><div class=bpx-player-video-wrap><video muted playsinline></video></div></div><div class="bpx-player-progress-area bpx-player-control-top"></div><div class=bpx-player-control-bottom><div class=bpx-player-control-bottom-right><button class=bpx-player-ctrl-full>全屏</button></div></div></div>`,
      contentType: "text/html",
    }),
  );
  const openFixture = async () => {
    await q.goto("https://www.bilibili.com/video/BVBezelFixture");
    await q.evaluate(async (s) => {
      const v = document.querySelector("video");
      v.src = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: "video/webm" }),
      );
      await new Promise((r, reject) => {
        v.onloadeddata = r;
        v.onerror = reject;
      });
    }, readFileSync("tests/chart.webm").toString("base64"));
  };

  if (!process.env.TEST_EXTENSION) {
    // Cold start with the bezel alone. A paused upload can precede the first decoded frame.
    const failures = [];
    const collectFailure = (message) => {
      if (/Bezel unavailable|render-failed|WebGL.*INVALID_OPERATION/.test(message.text()))
        failures.push(message.text());
    };
    q.on("console", collectFailure);
    await seedPlayback(true);
    await openFixture();
    const canvas = q.locator("canvas.retrocrt-output");
    await canvas.waitFor({ state: "visible" });
    await q.evaluate(() => {
      document.querySelector("video").currentTime = 0.5;
    });
    await q.waitForFunction(() => {
      const video = document.querySelector("video");
      return video.paused && !video.seeking && video.currentTime === 0.5 && video.readyState >= 2;
    });
    await q.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    assert.deepEqual(failures, []);
    assert.equal(await canvas.isVisible(), true, "Bezel must remain visible after the first paused seek");
    q.off("console", collectFailure);
    await q.goto("about:blank");
    console.log("PASS cold bezel start and paused seek");
  }
  await seedPlayback(false);
  await openFixture();
  await q.bringToFront();
  const tab = await p.evaluate(async () => {
    const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
    return { id: t.id };
  });
  tab.url = q.url();
  // A toolbar action normally grants activeTab. Supply the fixture tab only, keep the real port.
  await p.addInitScript((tab) => {
    if (location.pathname === "/popup.html") chrome.tabs.query = async () => [tab];
  }, tab);
  await p.goto(prefix + "popup.html");
  await q.waitForSelector(".retrocrt-entry", { state: "attached" });
  await p.waitForFunction(
    () => !document.querySelector("#quick-osdClock")?.disabled && !!document.querySelector("#quick-osdClock"),
  );
  assert.deepEqual(errors, []);
  const tap = async (s) => q.locator(s).evaluate((b) => b.click());
  const open = async () => {
    if (!(await q.locator(".rc-tuner").isVisible())) await tap(".retrocrt-entry");
  };
  const expectFilter = (id) =>
    q.waitForFunction((id) => {
      const el = document.querySelector(".retrocrt-entry");
      return el?.dataset.status === "ON" && el.dataset.effect === id;
    }, id);
  await open();
  const line = "[data-tune=filter] ";
  await tap(line + "[role=switch]");
  await expectFilter("original/classic.glslp");
  // Synthetic lifecycle events exercise listener cleanup, not browser BFCache eligibility.
  if (!process.env.STRUCTURAL_PROBE) {
    const diagnostics = () =>
      p.evaluate((id) => chrome.tabs.sendMessage(id, { type: "retrocrt-playback-diagnostics" }), tab.id);
    const start = await diagnostics();
    const fire = (kind) =>
      q.evaluate((type) => window.dispatchEvent(new PageTransitionEvent(type, { persisted: true })), kind);
    await fire("pagehide");
    const off = await diagnostics();
    assert.equal(off.canvases, 0);
    assert.equal(off.renderersCreated, off.renderersDisposed);
    await fire("pageshow");
    await expectFilter("original/classic.glslp");
    const resumed = await diagnostics();
    assert.equal(resumed.session > start.session, true);
    assert.equal(resumed.canvases, 1);
    assert.equal(resumed.renderersCreated - resumed.renderersDisposed, 1);
    assert.equal(await q.locator(".retrocrt-entry").count(), 1);
    await q.evaluate(() => history.pushState(null, "", "/video/BVSecondFixture"));
    await q.waitForFunction(() => document.querySelectorAll(".retrocrt-entry").length === 1);
    await expectFilter("original/classic.glslp");
    const after = await diagnostics();
    assert.equal(after.session > resumed.session, true);
    assert.equal(after.canvases, 1);
    assert.equal(after.renderersCreated - after.renderersDisposed, 1);
    assert.equal(after.pendingSelection, false);
    assert.deepEqual(errors, []);
    console.log("PASS pagehide, pageshow, SPA replacement and single active renderer");
  }
  await open();
  await tap(line + '[data-dir="1"]');
  await expectFilter("original/studio.glslp");
  await open();
  await tap(line + '[data-dir="-1"]');
  await expectFilter("original/classic.glslp");
  await open();
  await q.locator(line + "[data-value]").press("ArrowRight");
  await expectFilter("original/studio.glslp");
  await open();
  await q.locator(line + "[data-value]").press("ArrowLeft");
  await expectFilter("original/classic.glslp");
  const clock = p.locator("#quick-osdClock");
  await clock.waitFor();
  if (!(await clock.isChecked())) await clock.check();
  await p.selectOption("#quick-osdTime", "always");
  if (process.env.STRUCTURAL_PROBE) {
    assert.equal(await p.locator("[data-optic=osdTime]").count(), 0);
    await q.waitForFunction(
      () => document.querySelector("[data-tune=clock] [data-value] span")?.textContent === "全屏常显",
    );
    await p.selectOption("#quick-osdTime", "brief");
    await q.waitForFunction(
      () => document.querySelector("[data-tune=clock] [data-value] span")?.textContent === "入场与整点",
    );
  } else {
    await p.waitForFunction(() => document.querySelector("[data-optic=osdTime]").value === "always");
    await p.locator("[data-optic=osdTime]").evaluate((el) => {
      el.value = "brief";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await p.waitForFunction(() => document.querySelector("#quick-osdTime").value === "brief");
  }
  const shot = async (page, what, name) => {
    if (process.env.SHOTS)
      await page.locator(what).screenshot({ path: resolve(process.env.SHOTS, name + ".png") });
  };
  await open();
  const density = (mode) =>
    q.waitForFunction((m) => document.querySelector(".retrocrt-picker")?.dataset.density === m, mode);
  await density("compact");
  assert.equal(
    await q
      .locator(line + '[data-dir="1"]')
      .getAttribute("title")
      .then((t) => t.endsWith("下一项")),
    true,
  );
  await shot(q, ".retrocrt-picker", "compact");
  await shot(p, "main", "popup");
  assert.equal(await p.textContent('[data-source="builtin"] [data-source-count]'), "3");
  assert.equal(await p.getAttribute("#current-filter", "data-filter-state"), "applied");
  // Simulate a long library without adding presets to the player's catalog.
  await p.click("#search-toggle");
  const listScroll = () => p.locator(".popup-list").evaluate((el) => el.scrollTop);
  await p.locator("#filters").evaluate((el) => (el.style.minHeight = "220px"));
  await p.locator(".popup-list").evaluate((el) => (el.scrollTop = 48));
  assert.equal(await listScroll(), 48);
  await p.click("#filter-heading");
  await p.locator("#popup-parameters").waitFor();
  await p.keyboard.press("Escape");
  await p.locator("#popup-home").waitFor();
  assert.equal(await listScroll(), 48, "Returning keeps the library scroll position");
  await p.fill("#filter-search", "CRT");
  assert.equal(await listScroll(), 0, "A new search resets the library scroll position");
  await p.locator("#filters").evaluate((el) => el.style.removeProperty("min-height"));
  await p.click("#search-toggle");
  // The favorites view changes the first title. Both headers must still open settings without toggling effects.
  const powerState = () =>
    p.locator("#power, #bezel").evaluateAll((inputs) => inputs.map((el) => el.checked));
  const initialPower = await powerState();
  await p.click("#favorite-scope");
  for (const [heading, action, panel] of [
    ["#filter-heading", "#parameters-open", "#popup-parameters"],
    ["#tv-heading", "#bezel-open", "#popup-bezel"],
  ]) {
    await p.click(heading);
    await p.locator(panel).waitFor();
    await p.keyboard.press("Escape");
    await p.locator("#popup-home").waitFor();
    assert.equal(await p.locator(action).evaluate((el) => el === document.activeElement), true);
    assert.deepEqual(await powerState(), initialPower);
    assert.equal(await p.getAttribute("#favorite-scope", "aria-pressed"), "true");
  }
  await p.click("#favorite-scope");
  for (const [lang, label] of [
    ["en", "Filter"],
    ["zh-TW", "濾鏡"],
    ["bilingual", "滤镜"],
    ["zh-CN", "滤镜"],
  ]) {
    await p.evaluate((language) => chrome.storage.local.set({ retrocrtLanguage: language }), lang);
    await q.waitForFunction(
      (text) => document.querySelector("[data-tune=filter] [data-label]")?.textContent === text,
      label,
    );
  }
  await tap(".retrocrt-original");
  await q.waitForFunction(
    () => document.querySelector(".retrocrt-original").getAttribute("aria-pressed") === "true",
  );
  await tap(".retrocrt-original");
  await expectFilter("original/classic.glslp");
  await open();
  await tap("[data-nav=browse]");
  await q.locator(".retrocrt-library .rcp-open").waitFor();
  assert.equal(
    await q.locator(".retrocrt-library").evaluate((el) => {
      let leaked = false;
      const track = () => {
        leaked = true;
      };
      document.addEventListener("wheel", track);
      el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 120 }));
      document.removeEventListener("wheel", track);
      return leaked;
    }),
    false,
  );
  const search = q.locator(".retrocrt-library .retrocrt-search");
  await search.fill("HUD");
  await q.waitForFunction(() => document.querySelectorAll(".retrocrt-filter-row").length === 1);
  const star = q.locator(".retrocrt-library .retrocrt-favorite");
  await star.evaluate((b) => b.click());
  await q.waitForFunction(
    () =>
      document.querySelector(".retrocrt-library .retrocrt-favorite")?.getAttribute("aria-pressed") === "true",
  );
  await search.fill("");
  await tap(".retrocrt-library .rcp-open");
  await q.locator(".rc-profiles").waitFor();
  await tap(".rc-profiles [data-home]");
  await tap(".retrocrt-library [data-home]");
  await open();
  await tap("[data-nav=adjust]");
  await p.click("#parameters-open");
  const slider = ".retrocrt-parameter input[type=range]";
  const getValue = async (page) => page.locator(slider).first().inputValue();
  const first = await getValue(p);
  assert.equal(await getValue(q), first);
  await p
    .locator(slider)
    .first()
    .evaluate((el) => {
      if (el.value === el.max) el.stepDown();
      else el.stepUp();
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  await q.waitForFunction(([s, v]) => document.querySelector(s).value !== v, [slider, first]);
  assert.equal(await getValue(q), await getValue(p));
  await p.reload();
  await p.click("#parameters-open");
  await p.waitForFunction(([s, v]) => document.querySelector(s)?.value === v, [slider, await getValue(q)]);

  // A separate real extension port exercises business requests without depending on menu placement.
  const command = async (action) => {
    const { outcome, stateMs, resultMs } = await p.evaluate(sendPopupCommand, {
      id: tab.id,
      action,
      drawTimeoutMs,
    });
    if (action.action === "profile")
      console.log(`profile.${action.op} state=${stateMs}ms result=${resultMs}ms outcome=${outcome}`);
    return outcome;
  };
  const snapshot = () =>
    p.evaluate(
      (id) => chrome.tabs.sendMessage(id, { type: "retrocrt-playback-get" }, { frameId: 0 }),
      tab.id,
    );
  const edited = await getValue(q);
  assert.equal(
    await command({
      action: "parameter",
      source: "original/classic.glslp",
      epoch: -1,
      edit: { kind: "reset" },
    }),
    "error",
  );
  assert.equal(await command({ action: "step", direction: 1 }), "confirm");
  await q.locator("[data-switch=cancel]").waitFor();
  await tap("[data-switch=cancel]");
  assert.equal(await getValue(q), edited);
  await expectFilter("original/classic.glslp");
  await q
    .locator("[data-parameter-reset]")
    .first()
    .evaluate((b) => b.click());
  await p.waitForFunction(([s, v]) => document.querySelector(s).value === v, [slider, first]);
  await q.bringToFront();
  await q.evaluate(() => document.querySelector(".bpx-player-container").requestFullscreen());
  await open();
  await density("comfortable");
  await q.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
  await open();
  await q.locator(".rc-tuner").waitFor();
  await shot(q, ".retrocrt-picker", "fullscreen");
  await q.evaluate(() => document.exitFullscreen());
  await density("compact");

  for (const linked of [true, false]) {
    assert.equal(await command({ action: "optic", key: "linked", value: linked }), "done");
    assert.equal(await command({ action: "bezel", enabled: true }), "done");
    assert.equal(await command({ action: "power", enabled: false }), "done");
    const view = await snapshot();
    assert.equal(view.enabled, false);
    assert.equal(view.television.bezel, !linked);
    if (!linked) {
      assert.equal(await command({ action: "compare" }), "done");
      assert.equal((await snapshot()).comparing, true);
      assert.equal(await command({ action: "compare" }), "done");
    }
    assert.equal(await command({ action: "power", enabled: true }), "done");
    await expectFilter("original/classic.glslp");
    assert.equal((await snapshot()).television.bezel, true);
  }
  assert.equal(await command({ action: "profile", op: "save", name: "Fixture" }), "done");
  const profile = await p.evaluate(async () =>
    Object.keys(await chrome.storage.local.get(null)).find((k) => k.startsWith("profile:")),
  );
  assert.ok(profile);
  const readProfile = () => p.evaluate(async (key) => (await chrome.storage.local.get(key))[key], profile);
  const updateProfile = async (op) => {
    assert.equal(await command({ action: "profile", op, id: profile, name: "Renamed" }), "done", op);
  };
  await updateProfile("favorite");
  assert.equal((await readProfile()).favorite, true);
  await updateProfile("rename");
  assert.equal((await readProfile()).name, "Renamed");
  // Reapply with the bezel already active, as in the original failing sequence.
  const applyProfile = async () => {
    await updateProfile("apply");
    const restored = await snapshot();
    assert.equal(restored.appliedPresetId, "original/classic.glslp");
    assert.equal(restored.television.bezel, true);
  };
  assert.equal((await snapshot()).television.bezel, true);
  await applyProfile();
  console.log("PASS profile applied with active bezel");
  // Distinguish a restored profile from an acknowledgement that did nothing.
  assert.equal(await command({ action: "bezel", enabled: false }), "done");
  assert.equal((await snapshot()).television.bezel, false);
  await applyProfile();
  console.log("PASS profile restored disabled bezel");
  await updateProfile("delete");
  assert.equal(
    await p.evaluate(async (key) => Object.hasOwn(await chrome.storage.local.get(key), key), profile),
    false,
  );
  await q.evaluate(async () => {
    const video = document.querySelector("video");
    const ready = new Promise((resolve) => video.addEventListener("seeked", resolve, { once: true }));
    video.currentTime = 0.25;
    await ready;
  });
  await expectFilter("original/classic.glslp");
  assert.equal((await snapshot()).appliedPresetId, "original/classic.glslp");
  assert.equal(await command({ action: "parameter", edit: { kind: "save" }, name: "Isolated copy" }), "done");
  const custom = (await snapshot()).selectedPresetId;
  assert.match(custom, /^custom:/);
  const saved = await p.evaluate(async (id) => {
    const key = "retrocrtCustom:" + id;
    return (await chrome.storage.local.get(key))[key];
  }, custom);
  assert.equal(saved.base, "original/classic.glslp");
  assert.equal(saved.name, "Isolated copy");
  assert.equal(await command({ action: "select", id: "original/studio.glslp" }), "done");
  await expectFilter("original/studio.glslp");
  assert.equal(await command({ action: "select", id: custom }), "done");
  await expectFilter(custom);
  console.log("PASS paused seek, save custom preset and reapply via popup port");
  console.log(
    "PASS stale parameter, cancel without losing draft, linked and independent power, bezel-only comparison, profiles",
  );
  // A shortcut must work even in a detached home with no details page.
  {
    const result = await p.evaluate(() => {
      const home = document.createElement("div");
      home.innerHTML = '<div data-quick="osdTime"></div>';
      const actions = [];
      const paint = RetroCrt.bindQuickTV(home, (change) => actions.push(change));
      paint({ ...RetroCrt.televisionDefaults, osdClock: true }, false);
      const select = home.querySelector("select");
      select.value = "always";
      select.dispatchEvent(new Event("input"));
      return actions;
    });
    assert.deepEqual(result, [{ key: "osdTime", value: "always" }]);
  }
  // Moving the dial button and slider into separate wrappers must preserve their associations.
  const tv = await p.evaluate(() => {
    const panel = document.createElement("section");
    panel.innerHTML = RetroCrt.tvTemplate;
    const next = panel.querySelector('[aria-controls="retrocrt-tv-cabinet"][data-delta="1"]');
    const slider = panel.querySelector('[data-optic="strength"]');
    for (const control of [next, slider]) {
      const wrap = document.createElement("div");
      control.replaceWith(wrap);
      wrap.append(control);
    }
    const changes = [];
    const paint = RetroCrt.bindTV(
      panel,
      (change) => changes.push(change),
      () => {},
    );
    const settings = { ...RetroCrt.televisionDefaults, bezel: true, cabinet: "classic", reflection: true };
    paint(settings, false, "");
    next.click();
    slider.value = "35";
    slider.dispatchEvent(new Event("input"));
    const value = panel.querySelector('output[for="retrocrt-tv-strength"]').value;
    paint(settings, true, "");
    next.click();
    return { changes, value, disabled: next.disabled };
  });
  assert.deepEqual(tv, {
    changes: [
      { key: "cabinet", value: "monitor" },
      { key: "strength", value: 35 },
    ],
    value: "35%",
    disabled: true,
  });
  assert.deepEqual(errors, []);
  console.log(
    "PASS player, power, arrows, keyboard, clock, compare, profiles, temporary tuning across popup reopen, fullscreen",
  );
} finally {
  await ctx.close();
}

// Playwright serializes this function into the extension page. Each port carries exactly one command.
async function sendPopupCommand({ id, action, drawTimeoutMs }) {
  const operation = [action.action, action.op ?? action.edit?.kind].filter(Boolean).join(".");
  const started = performance.now();
  const port = chrome.tabs.connect(id, { name: RetroCrt.popupPortName, frameId: 0 });
  const requestId = 42;
  const phaseTimeoutMs = 4500;
  let sentAt;
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      const fail = (reason) => {
        const phase = sentAt === undefined ? "state" : "result";
        const elapsed = Math.round(performance.now() - (sentAt ?? started));
        reject(new Error(`${operation} waiting for ${phase} (${elapsed}ms): ${reason}`));
      };
      port.onDisconnect.addListener(() => fail(chrome.runtime.lastError?.message ?? "port disconnected"));
      timer = setTimeout(() => fail("timeout"), phaseTimeoutMs);
      port.onMessage.addListener((msg) => {
        if (sentAt === undefined && msg.type === "state") {
          clearTimeout(timer);
          sentAt = performance.now();
          // Applying a profile waits for the first rendered frame, like expectFilter.
          const waitMs =
            action.action === "profile" && action.op === "apply" ? drawTimeoutMs : phaseTimeoutMs;
          timer = setTimeout(() => fail("timeout"), waitMs);
          try {
            const { session, editor } = msg.playback;
            const context =
              action.action === "parameter" ? { source: editor.source, epoch: editor.epoch } : {};
            port.postMessage({ session, ...context, ...action, requestId });
          } catch (error) {
            fail(error.message);
          }
        } else if (sentAt !== undefined && msg.type === "result" && msg.requestId === requestId) {
          resolve({
            outcome: msg.outcome,
            stateMs: Math.round(sentAt - started),
            resultMs: Math.round(performance.now() - sentAt),
          });
        }
      });
    });
  } finally {
    clearTimeout(timer);
    port.disconnect();
  }
}
