import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import ts from "typescript";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const { options, fileNames } = ts.parseJsonConfigFileContent(JSON.parse(read("tsconfig.json")), ts, ".");
const program = ts.createProgram(
  [
    ...fileNames,
    "src/popup-view-model.ts",
    "src/popup-filter-view.ts",
    "src/playback-page.ts",
    "src/popup-connection.ts",
    "tests/types.ts",
  ],
  {
    ...options,
    outFile: undefined,
  },
);
test("command types and strict compilation", () => {
  assert.equal(ts.formatDiagnostics(ts.getPreEmitDiagnostics(program), ts.sys), "");
});
const box = vm.createContext({ queueMicrotask, performance, setTimeout, clearTimeout });
for (const file of [
  "ui-labels",
  "messages",
  "message-model",
  "bezel-settings",
  "osd-art",
  "playback",
  "playback-store",
  "preferences",
  "playback-preferences",
  "display-memory",
  "frame-driver",
  "watch-context",
  "preset-selection",
  "renderer-session",
  "player-library",
  "switch-guard",
  "filter-commands",
  "power-controller",
  "popup-view-model",
  "playback-presentation",
  "popup-protocol",
  "popup-commands",
  "popup-bridge",
  "playback-page",
  "popup-connection",
]) {
  const unit = program.getSourceFile("src/" + file + ".ts");
  assert.ok(unit);
  program.emit(unit, (_, js) => vm.runInContext(js, box));
}
const app = box.RetroCrt;
// Keep the Chrome-backed asset registry outside the unit environment.
app.original = "original";
test("saved TV identities select the rebranded cabinet and both station marks", () => {
  const saved = app.readTV({ cabinet: "macbook", osdStation: true, osdArt: "bili" });
  assert.equal(app.cabinetThemes[saved.cabinet].label, app.uiLabels.graphite);
  assert.equal(app.tvChoices.osdArt[saved.osdArt], app.uiLabels.retroStation);
  assert.match(app.stationMark("999"), /CH 999<\/text>/);
  const other = app.readTV({ osdArt: "leopard" });
  assert.equal(app.tvChoices.osdArt[other.osdArt], app.uiLabels.triplePlay);
  for (const beat of ["like", "coin", "star"]) {
    assert.ok(app.tripleWiggleMark.includes('class="lp-' + beat + '"'));
  }
});

test("all TV values cycle and survive reload; invalid keys and mismatched data are rejected", () => {
  for (const [key, choice] of Object.entries(app.tvChoices)) {
    const keys = Object.keys(choice);
    assert.ok(keys.includes(app.televisionDefaults[key]));
    for (const [i, value] of keys.entries()) {
      assert.equal(app.readTV({ [key]: value })[key], value);
      const next = app.nextTVChoice(key, value, 1);
      assert.equal(next, keys[(i + 1) % keys.length]);
      assert.equal(app.nextTVChoice(key, next, -1), value);
    }
  }
  for (const [key, value] of [
    ["osdClock", 77],
    ["osdTime", "rolling"],
    ["layout", "constructor"],
    ["strength", 101],
    ["glareX", 1.5],
    ["linked", 0],
    ["__proto__", false],
  ]) {
    assert.equal(app.isTVEdit({ key, value }), false);
    assert.deepEqual(app.readTV({ [key]: value }), app.readTV({}));
  }
  assert.equal(app.tvDisabled("osdTime", { osdClock: false }, false), true);
  assert.equal(app.tvDisabled("osdTime", { osdClock: true }, false), false);
  assert.equal(app.tvDisabled("osdTime", { osdClock: true }, true), true);
});
test("phase is derived without DOM state", () => {
  const phase = (overrides) =>
    app.presentPlayback({ ready: true, playbackEnabled: true, appliedId: "tv", ...overrides }).phase;
  assert.equal(phase({ ready: false }), "waiting");
  assert.equal(phase({ comparing: true }), "comparison");
  assert.equal(phase({ blocked: true }), "fallback");
  assert.equal(phase({ code: "failed" }), "fallback");
  assert.equal(phase({ code: "waiting", appliedId: null }), "applying");
  assert.equal(phase({ changing: true }), "applying");
  assert.equal(phase({}), "on");
  assert.equal(phase({ appliedId: null, playbackEnabled: false }), "off");
});
function popupConnectionFixture(tab) {
  let receive, disconnect;
  const sent = [],
    events = [];
  const port = {
    onMessage: {
      addListener: (listener) => {
        receive = listener;
      },
    },
    onDisconnect: {
      addListener: (listener) => {
        disconnect = listener;
      },
    },
    postMessage: (command) => sent.push(command),
    disconnect: () => disconnect(),
  };
  const connection = app.createPopupConnection(
    {
      runtime: {},
      tabs: {
        query: async () => [tab],
        connect: (id) => {
          events.push(["connected", id]);
          return port;
        },
      },
    },
    {
      state: (playback, changed) => events.push(["state", playback.session, changed]),
      result: (reply) => events.push(["result", reply.requestId]),
      unavailable: (reason) => events.push(["unavailable", reason]),
    },
  );
  return {
    connection,
    sent,
    events,
    state: (session) => receive({ type: "state", playback: { session } }),
    result: (requestId) => receive({ type: "result", requestId, outcome: "done" }),
  };
}

test("popup accepts only the latest reply in the active session and ignores late messages", async () => {
  const { connection, events, sent, state, result } = popupConnectionFixture({ id: 9 });
  await connection.connect();
  const action = { action: "compare" };
  assert.equal(connection.send(action), false);
  state(4);
  assert.equal(connection.send(action), true);
  connection.send(action);
  result(sent[0].requestId);
  state(5);
  result(sent[1].requestId);
  connection.send(action);
  result(sent[2].requestId);
  connection.close();
  state(6);
  result(sent[2].requestId);
  assert.equal(connection.send(action), false);
  assert.deepEqual(
    sent.map((cmd) => cmd.session),
    [4, 4, 5],
  );
  assert.deepEqual(events, [
    ["connected", 9],
    ["state", 4, false],
    ["state", 5, true],
    ["result", sent[2].requestId],
  ]);
});

test("popup close during tab lookup and startup timeout cannot revive a port", async (t) => {
  const tab = { id: 7, url: "https://www.bilibili.com/video/BV1/" };
  const closed = popupConnectionFixture(tab);
  const pending = closed.connection.connect();
  closed.connection.close();
  await pending;
  assert.deepEqual(closed.events, []);
  let timeout;
  t.mock.method(box, "setTimeout", (callback) => {
    timeout = callback;
    return 1;
  });
  t.mock.method(box, "clearTimeout", () => {});
  const idle = popupConnectionFixture(tab);
  await idle.connection.connect();
  timeout();
  idle.state(8);
  assert.deepEqual(idle.events, [
    ["connected", 7],
    ["unavailable", "retry"],
  ]);
});

test("popup port rejects old sessions and malformed edits, replies once and stops on disconnect", async () => {
  const log = [],
    calls = [];
  let receive,
    disconnect,
    session = 7;
  const host = {
    isCurrentWatch: (id) => id === session,
    playerReady: () => true,
    saving: () => false,
    busy: () => false,
    parameter: (cmd, reply) => {
      calls.push(cmd.action);
      reply("done");
    },
    editTV: (cmd) => calls.push(cmd.key),
  };
  const bridge = new app.PopupBridge(() => ({ session }), host);
  const port = {
    name: app.popupPortName,
    sender: { id: "ext", url: "chrome-extension://ext/popup.html" },
    postMessage: (m) => log.push(m),
    onMessage: {
      addListener: (f) => {
        receive = f;
      },
    },
    onDisconnect: {
      addListener: (f) => {
        disconnect = f;
      },
    },
  };
  bridge.connect(port, "another", "chrome-extension://ext/");
  assert.equal(bridge.connected, false);
  bridge.connect(port, "ext", "chrome-extension://ext/");
  session++;
  const command = { session, action: "optic", key: "osdClock", value: true, requestId: 1 };
  receive({ ...command, session: 7 });
  receive({ ...command, value: 77, requestId: 2 });
  receive({ ...command, requestId: 3 });
  receive({ session, action: "parameter", requestId: 4 });
  assert.equal(log[1].message.code, "videoChanged");
  assert.equal(log[2].message.code, "actionFailed");
  assert.deepEqual(
    log.slice(1).map((m) => [m.requestId, m.outcome]),
    [
      [1, "error"],
      [2, "error"],
      [3, "done"],
      [4, "done"],
    ],
  );
  bridge.queue();
  bridge.queue();
  await Promise.resolve();
  assert.equal(log.length, 6);
  bridge.queue();
  disconnect();
  receive(command);
  await Promise.resolve();
  assert.deepEqual(calls, ["osdClock", "parameter"]);
  assert.equal(log.length, 6);
  assert.equal(bridge.connected, false);
});
test("presentation modules have no browser storage or renderer dependency", () => {
  for (const name of [
    "tv-menu",
    "player-view",
    "filter-library-view",
    "popup-filter-view",
    "bezel-controls",
    "popup-bridge",
    "popup-commands",
    "playback-presentation",
  ]) {
    assert.doesNotMatch(
      read("src/" + name + ".ts"),
      /\b(?:extensionApi|browserAPI|Renderer|localStorage|indexedDB)\b/,
    );
  }
  for (const name of ["player-view", "content"])
    assert.doesNotMatch(read("src/" + name + ".ts"), /retrocrt-home|retrocrt-name/);
  for (const name of ["playback-presentation", "popup-commands", "bezel-settings"])
    assert.doesNotMatch(read("src/" + name + ".ts"), /\b(?:document\.|window\.|HTMLElement\b)/);
});

function tab() {
  return new app.PlaybackStore(app.original, app.televisionDefaults);
}

test("per-tab state is synchronous, isolated and delivered in coherent batches", async () => {
  const a = tab(),
    b = tab(),
    log = [];
  const before = a.state;
  const unsubscribe = a.subscribe((state, prev) => log.push([state, prev]));
  a.nextSelection();
  a.setFavorite("x", true);
  a.patch({ requestedPresetId: "x" });
  assert.equal(a.state.requestedPresetId, "x");
  assert.equal(before.favorites.has("x"), false);
  assert.equal(b.state.favorites.has("x"), false);
  assert.equal(b.state.selectionEpoch, 0);
  assert.equal(log.length, 0);
  await Promise.resolve();
  assert.equal(log.length, 1);
  assert.equal(log[0][1], before);
  assert.equal(log[0][0], a.state);
  a.patch({ requestedPresetId: "x" });
  await Promise.resolve();
  assert.equal(log.length, 1);
  unsubscribe();
  a.nextSession();
  await Promise.resolve();
  assert.equal(log.length, 1);
});

test("pending requests protect the selected preset and master power restores only the prior effects", async () => {
  const store = tab();
  store.patch({
    readyWatch: store.state.watchSession,
    selectedPresetId: "classic",
    requestedPresetId: "studio",
    playbackEnabled: true,
    televisionSettings: { ...store.state.televisionSettings, linked: false, bezel: true },
  });
  const calls = [];
  const controller = app.createPowerController(store, {
    isCurrentWatch: (id) => id === store.state.watchSession,
    busy: () => false,
    pending: () => false,
    requestOSD() {},
    pin() {},
    async filterPower(enabled) {
      calls.push(["filter", enabled]);
      store.patch({ playbackEnabled: enabled });
    },
    changeTelevision(next, { persist, redraw = true }) {
      calls.push(["bezel", next.bezel, persist, redraw]);
      store.patch({ televisionSettings: next });
    },
  });
  await controller.toggleEffects();
  assert.equal(app.profilesBusy(store.state, false), true);
  assert.deepEqual(calls, []);
  store.patch({ requestedPresetId: "classic" });
  await controller.toggleEffects();
  assert.equal(store.state.selectedPresetId, "classic");
  await controller.toggleEffects();
  assert.deepEqual(calls, [
    ["bezel", false, true, false],
    ["filter", false],
    ["filter", true],
    ["bezel", true, true, true],
  ]);
  assert.equal(store.state.televisionSettings.linked, false);
});

test("a cancelled video frame cannot clear or submit its successor", () => {
  const callbacks = [],
    drawn = [];
  const video = {
    requestVideoFrameCallback(f) {
      return callbacks.push(f);
    },
    cancelVideoFrameCallback(id) {
      assert.equal(id, 1);
    },
  };
  const driver = app.createFrameDriver({
    current: () => video,
    submitted: (_, now) => drawn.push(now),
    schedule() {},
  });
  driver.request(video);
  driver.cancelFrame();
  driver.request(video);
  driver.request(video);
  assert.equal(callbacks.length, 2);
  callbacks[0](1, {});
  assert.equal(driver.driver, "rVFC");
  callbacks[1](2, {});
  assert.equal(driver.driver, null);
  assert.deepEqual(drawn, [2]);
});

test("draft, request and session identity are checked again after async save", async () => {
  const store = tab(),
    applied = [];
  let finish;
  const guard = app.createSwitchGuard(store, {
    available: () => true,
    dirty: () => true,
    isCurrentWatch: (id) => id === store.state.watchSession,
    page: () => "browse",
    show() {},
    target() {},
    notice() {},
    save: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    proceed: (request) => applied.push(request.id),
  });
  const select = app.createFilterCommands(store, {
    isCurrentWatch: () => true,
    dirty: () => true,
    confirm: guard.confirmParameterSwitch,
    cancel: guard.cancelSwitch,
    reveal: () => true,
    apply: async (id) => {
      applied.push(id);
    },
  });
  const replies = [];
  select("a", { reply: (reply) => replies.push(reply) });
  assert.deepEqual(replies, ["confirm"]);
  let save = guard.decide("save");
  select("b", { fromBrowser: true });
  finish(true);
  await save;
  assert.equal(guard.current.id, "b");
  assert.equal(guard.current.fromBrowser, true);
  save = guard.decide("save");
  store.patch({ parameterValues: new Map([["brightness", 1]]) });
  finish(true);
  await save;
  assert.equal(guard.current, null);
  select("c");
  save = guard.decide("save");
  store.nextSession();
  finish(true);
  await save;
  assert.deepEqual(applied, []);
  select("d");
  await guard.decide("discard");
  assert.deepEqual(applied, ["d"]);
});

test("out-of-order writes cannot clear newer scene edits or failures", async () => {
  const promises = [],
    events = [];
  const cache = new app.DisplayMemory({
    saveTuning: () => new Promise((resolve, reject) => promises.push({ resolve, reject })),
  });
  const key = app.memoryKey("lines", false);
  const save = (n) => cache.save(key, new Map([["depth", n]]), () => events.push(n));
  const a = save(0.2),
    b = save(0.3);
  cache.receive(key, { depth: 0.1 });
  promises[0].reject();
  await a;
  assert.equal(cache.writing(key), true);
  assert.equal(cache.failed(key), false);
  promises[1].reject();
  await b;
  assert.equal(cache.failed(key), true);
  assert.equal(cache.busy, true);
  const c = save(0.4);
  promises[2].resolve();
  await c;
  assert.equal(cache.get(key).depth, 0.4);
  assert.equal(cache.get(app.memoryKey("lines", true)), undefined);
  assert.equal(cache.busy, false);
  assert.deepEqual(events, [0.3, 0.4]);
});

test("deleting a profile clears only its own startup default", async () => {
  const local = { a: 1, b: 1 };
  const prefs = new app.Preferences({
    async get() {
      return local;
    },
    async set(entries) {
      Object.assign(local, entries);
    },
    async remove(id) {
      delete local[id];
    },
  });
  await prefs.savePlayback({ strategy: "default", defaultPresetId: "a" });
  await prefs.deleteProfile("b");
  assert.equal(local[app.playbackPreferencesKey].defaultPresetId, "a");
  await prefs.deleteProfile("a");
  assert.equal(local[app.playbackPreferencesKey].strategy, "original");
  assert.equal(local[app.playbackPreferencesKey].defaultPresetId, null);
  assert.equal("a" in local, false);
});

test("popup separates browsing from selection and searches across sources", () => {
  const presets = ["builtin", "imported", "custom"].map((source, i) => ({
    source,
    id: String(i),
    search: source,
  }));
  const state = {
    presets,
    favorites: ["1"],
    phase: "applying",
    appliedId: "0",
    requestedId: "1",
    selected: presets[0],
  };
  const list = (options = {}) =>
    app
      .filterListModel(state, "builtin", { searchOpen: false, query: "", favoritesOnly: false, ...options })
      .entries.map((x) => x.id)
      .join("");
  assert.equal(list(), "0");
  assert.equal(list({ searchOpen: true, query: "import" }), "1");
  assert.equal(list({ favoritesOnly: true }), "1");
  assert.equal(list({ searchOpen: true }), "012");
  assert.equal(app.filterState(state, "0").status, "applied");
  assert.equal(app.filterState(state, "1").status, "loading");
});

test("entry adapters use storage ports and stable playback state", () => {
  for (const name of ["content", "import-manager", "settings-center", "popup"]) {
    assert.doesNotMatch(read("src/" + name + ".ts"), /\.storage\.local\s*\.\s*(?:set|remove|get)\s*\(/);
  }
  assert.doesNotMatch(
    read("src/content.ts"),
    /statusOverride\?*\.detail\s*===|retrocrt-precision|\.dataset\.status\s*===/,
  );
  for (const name of [
    "content",
    "osd",
    "renderer",
    "frame-loop",
    "frame-presenter",
    "player-media",
    "player-page",
    "player-panel",
  ]) {
    assert.doesNotMatch(
      read("src/" + name + ".ts"),
      /\.style\.visibility\s*[!=]==|\.dataset\.signal\s*[!=]==/,
    );
  }
});

test("newer favorite and custom changes win over the first storage read", async () => {
  const store = tab(),
    changes = [];
  let receive, finish;
  // Use isolated key names, independent of the browser API and of the live preset registry.
  Object.assign(app, {
    favoritePrefix: "f:",
    customPrefix: "c:",
    profilePrefix: "p:",
    importRevision: "imports",
  });
  const first = app.watchPlaybackPreferences(
    store,
    {
      readAll: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    },
    {
      addListener(listener) {
        receive = listener;
      },
    },
    { receive() {} },
    { updateCustom: (id, value) => changes.push([id, value]), ready() {} },
  );
  receive({ "f:a": {}, "f:b": { newValue: true }, "c:x": { newValue: "recent" } }, "local");
  finish({ "f:a": true, "f:c": true, "c:x": "old" });
  await first;
  assert.deepEqual([...store.state.favorites], ["b", "c"]);
  assert.deepEqual(changes, [["x", "recent"]]);
  assert.equal(store.state.favoritesReady, true);
});

test("content only wires and starts components, and the registry has one adapter", () => {
  const root = program.getSourceFile("src/content.ts");
  assert.ok(root);
  function visit(node) {
    if (ts.isVariableDeclarationList(node))
      assert.ok(node.flags & ts.NodeFlags.Const, "No mutable tab state in content");
    if (
      ts.isFunctionDeclaration(node) ||
      ts.isClassDeclaration(node) ||
      ts.isIfStatement(node) ||
      ts.isSwitchStatement(node) ||
      ts.isConditionalExpression(node) ||
      ts.isIterationStatement(node, false) ||
      ts.isTryStatement(node) ||
      ts.isAwaitExpression(node)
    )
      assert.fail("Move behavior out of the composition root: " + node.getText(root).slice(0, 80));
    if (ts.isIdentifier(node))
      assert.doesNotMatch(
        node.text,
        /^(?:patch|state|subscribe|addListener|addEventListener|document|querySelector|requestAnimationFrame|setTimeout|setInterval|dispose|setAttribute|fetch)$/,
      );
    // Wiring presenter.draw is allowed. Calling it here would bypass the frame loop.
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression))
      assert.notEqual(node.expression.name.text, "draw");
    ts.forEachChild(node, visit);
  }
  visit(root);
  for (const name of [
    "content",
    "watch-startup",
    "player-panel",
    "preset-selection",
    "player-library",
    "profile-session",
    "filter-switching",
    "popup-session",
    "player-messages",
    "custom-presets",
    "frame-presenter",
    "scene-tuning",
  ]) {
    assert.doesNotMatch(
      read("src/" + name + ".ts"),
      /\b(?:effects|effectNames|customPresets|importMessage|updateImportedEffects|updateCustomEffects)\b/,
      name,
    );
  }
});

test("a suspended watch and a delayed restore cannot take over a later route", () => {
  const store = tab();
  let key = "a";
  const watch = app.createWatchContext(store, () => key);
  watch.markReady();
  const first = watch.begin();
  assert.equal(watch.isCurrentWatch(first), true);
  key = "b";
  assert.equal(watch.routeChanged(), true);
  assert.equal(watch.isCurrentWatch(first), false);
  const second = watch.begin();
  watch.suspend();
  assert.equal(watch.isCurrentWatch(second), false);
  watch.resume();
  assert.equal(watch.isCurrentWatch(second), false);
  assert.equal(watch.isCurrentWatch(watch.begin()), true);
});

test("out-of-order preset loads, cancellation and first-frame ownership without a GPU", async () => {
  const store = tab();
  const loads = new Map(),
    closed = [],
    committed = [];
  let onFrame;
  function finishLoad(id) {
    const scheduled = new Promise((resolve) => {
      onFrame = resolve;
    });
    loads.get(id)();
    return scheduled;
  }
  const noop = () => {};
  const selection = app.createPresetSelection(
    store,
    { enabled: () => false, exitComparison: noop },
    { status: noop, override: noop },
    {
      loadEffectPreset: (id) =>
        new Promise((resolve) =>
          loads.set(id, () =>
            resolve({ imported: true, textures: [{ image: { close: () => closed.push(id) } }] }),
          ),
        ),
      available: () => true,
      isCurrentWatch: () => true,
      endMasterPause: noop,
      refreshAndSchedule: () => onFrame(),
      renderSelection: noop,
      renderParameters: noop,
      report: noop,
      activated: () => committed.push(store.state.selectedPresetId),
    },
  );
  const slow = selection.setEffect("slow"),
    next = selection.setEffect("next");
  await finishLoad("next");
  assert.equal(selection.pending.presetId, "next");
  assert.equal(store.state.selectedPresetId, "original");
  loads.get("slow")();
  await slow;
  assert.deepEqual(closed, ["slow"]);
  assert.equal(selection.pending.presetId, "next");
  selection.commit(selection.pending, new Map(), false, new Set());
  await next;
  assert.deepEqual(committed, ["next"]);
  const cancelled = selection.setEffect("cancel");
  await finishLoad("cancel");
  selection.cancelPendingSelection();
  await cancelled;
  assert.equal(selection.pending, null);
  assert.equal(store.state.selectedPresetId, "next");
  assert.deepEqual(closed, ["slow", "cancel"]);
});

test("a late context restore never disposes or schedules a replacement renderer", () => {
  const disposed = [],
    instances = [];
  let redraws = 0,
    retriesCancelled = 0;
  const noop = () => {};
  const session = app.createRendererSession(
    tab(),
    { pending: null },
    { enabled: () => true },
    { status: noop },
    { created: noop, disposed: noop, lost: noop },
    {
      create(onLoss) {
        const output = {
          hide: noop,
          canvas: new EventTarget(),
          dispose: () => disposed.push(output),
          lose: () => onLoss(new Event("webglcontextlost", { cancelable: true })),
          restore: () => output.canvas.dispatchEvent(new Event("webglcontextrestored")),
        };
        instances.push(output);
        return output;
      },
      suspended: () => false,
      cancelFrame: noop,
      resetSignal: noop,
      cancelRetry: () => retriesCancelled++,
      refreshAndSchedule: () => redraws++,
    },
  );
  const first = session.acquire();
  assert.equal(session.acquire(), first);
  first.lose();
  assert.equal(session.recovering, true);
  session.release();
  const second = session.acquire();
  first.restore();
  assert.equal(session.current, second);
  assert.equal(redraws, 0);
  second.lose();
  second.restore();
  second.restore();
  assert.equal(redraws, 1);
  assert.equal(session.current, null);
  assert.equal(retriesCancelled, 2);
  assert.deepEqual(disposed, instances);
});

test("only the newest import list reaches navigation and the open views", async () => {
  const store = tab(),
    reads = [];
  let entries = [],
    refreshes = 0;
  const library = app.createPlayerLibrary(
    store,
    {},
    {},
    {},
    { current: null },
    {
      fetchPacks: () => new Promise((resolve) => reads.push(resolve)),
      available: () => true,
      replaceImports: (packs) => {
        entries = packs;
      },
      entries: () => entries,
    },
    { suspended: () => false, importError: () => {}, refreshBrowser: () => refreshes++ },
  );
  const stale = library.syncImportedEffects(),
    fresh = library.syncImportedEffects();
  reads[1]([{ path: "current" }]);
  assert.equal(await fresh, true);
  reads[0]([{ path: "stale" }]);
  assert.equal(await stale, false);
  assert.equal(library.adjacentFilter(1), "current");
  assert.equal(refreshes, 1);
});

test("serialized diagnostics render in the selected language and preserve data literally", () => {
  const filename = "测试$&{0}.glslp";
  const item = JSON.parse(JSON.stringify(app.diagnosticOf(new app.AppError("missingDependency", filename))));
  assert.ok(app.isMessage(item));
  assert.equal(app.formatMessage(item, "en"), "Missing dependency · " + filename);
  assert.equal(app.formatMessage(item, "zh-TW"), "缺少依賴 · " + filename);
  for (const lang of ["bilingual", "zh-CN"])
    assert.equal(app.formatMessage(item, lang), "缺少依赖 · " + filename);
  assert.equal(
    app.formatMessage(app.msg("sampleTarget", 320, 240, 1, 1280, 720), "en"),
    "Decoded at 320×240, 1× speed. Requires 1280×720 at 1× speed.",
  );
  for (const invalid of [
    { code: "toString", values: [] },
    { code: "raw", values: [] },
    { code: "raw", values: [{}] },
    null,
  ])
    assert.equal(app.isMessage(invalid), false);
});

test("filter failure replies have one code for power, linked bezel and selection", async () => {
  const rejected = async () => {
    throw new Error("test failure");
  };
  const host = {
    isCurrentWatch: () => true,
    playerReady: () => true,
    busy: () => false,
    saving: () => false,
    television: () => ({ linked: true }),
    available: () => true,
    select: rejected,
    setPower: rejected,
    queuePopupState: () => {},
  };
  for (const command of [
    { action: "power", enabled: true },
    { action: "bezel", enabled: true },
    { action: "select", id: "tv" },
  ]) {
    const replies = [];
    app.routePopup(
      host,
      command,
      (result, message) => replies.push([result, message?.code]),
      () => {},
    );
    await Promise.resolve();
    assert.deepEqual(replies, [["error", "filterFailed"]]);
  }
  assert.equal(app.statusToken.failed, "FAILED");
  assert.match(read("extension/content.css"), /data-status="FAILED"/);
});
