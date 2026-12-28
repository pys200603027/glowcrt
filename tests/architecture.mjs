import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { relative, sep } from "node:path";
import test from "node:test";
import ts from "typescript";

// One role per handwritten source. Names are relative to src/ without the .ts suffix.
// Shared files must pass the checks in every bundle where they are compiled.
const modules = {
  composition: ["content"],
  model: [
    "bezel-settings",
    "comparison-controller",
    "custom-presets",
    "display-memory",
    "filter-commands",
    "filter-switching",
    "import-model",
    "import-zip",
    "legacy-diagnostics",
    "message-model",
    "parameter-commands",
    "parameter-presentation",
    "parameter-session",
    "parameter-view-model",
    "playback",
    "playback-page",
    "playback-presentation",
    "playback-store",
    "player-catalog",
    "player-library",
    "player-view-model",
    "popup-bridge",
    "popup-commands",
    "popup-protocol",
    "popup-session",
    "popup-view-model",
    "power-controller",
    "preset-selection",
    "presets",
    "profile-commands",
    "profile-model",
    "profile-session",
    "render-diagnostics",
    "scene-tuning",
    "switch-guard",
    "television-controller",
    "ui-contracts",
    "watch-context",
    "watch-startup",
  ],
  view: [
    "bezel-controls",
    "control-icons",
    "filter-library-view",
    "help",
    "panel-navigation",
    "parameter-editor",
    "player-layout",
    "player-panel",
    "player-view",
    "popup-editor",
    "popup-filter-view",
    "popup-library",
    "popup-navigation",
    "popup-view",
    "profile-view",
    "third-party",
    "tv-menu",
    "ui-controls",
  ],
  catalog: [
    "copy",
    "help-copy",
    "messages",
    "osd-art",
    "osd-glyphs",
    "player-menu-settings",
    "ui-labels",
    "zh-tw",
  ],
  runtime: [
    "frame-driver",
    "frame-loop",
    "frame-presenter",
    "metrics",
    "osd",
    "playback-feedback",
    "player-contracts",
    "player-diagnostics",
    "player-display",
    "player-media",
    "player-page",
    "renderer-session",
    "sample-controller",
    "signal-controller",
    "split",
    "video-binding",
  ],
  graphics: ["bezel-material", "bezel-monitor", "renderer", "shader-pipeline", "television"],
  platform: [
    "browser-api",
    "import-store",
    "import-worker",
    "playback-preferences",
    "popup-connection",
    "preferences",
    "shader-assets",
  ],
  page: [
    "appearance",
    "backup",
    "benchmark",
    "import-manager",
    "player-messages",
    "popup",
    "settings-center",
  ],
};
const generated = new Set(["src/backup-ranges.generated.ts", "src/resource-details.generated.ts"]);
const roles = new Map();
for (const [role, names] of Object.entries(modules)) {
  for (const name of names) {
    const path = "src/" + name + ".ts";
    assert.ok(!roles.has(path), "Duplicate role for " + path);
    roles.set(path, role);
  }
}
const local = (path) => relative(".", path).split(sep).join("/");
const read = (path) => readFileSync(path, "utf8");
const inputs = new Map();
const build = JSON.parse(read("package.json")).scripts.build;
for (const match of build.matchAll(/\btsc -p (tsconfig[\w.-]*\.json)\b/g)) {
  const config = match[1];
  const parsed = ts.getParsedCommandLineOfConfigFile(
    config,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (error) => assert.fail(error.messageText),
    },
  );
  assert.equal(ts.formatDiagnostics(parsed.errors, ts.sys), "");
  inputs.set(config, parsed);
}

test("every source has one role, a bundle and a package entry", () => {
  const disk = readdirSync("src", { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory() && entry.name !== ".DS_Store")
    .map((entry) => local(entry.parentPath + "/" + entry.name));
  const bundled = [...inputs.values()].flatMap((config) => config.fileNames.map(local));
  const packaged = read("scripts/files.txt")
    .split(/\r?\n/)
    .filter((path) => path.startsWith("src/"));
  const configs = readdirSync(".").filter((name) => /^tsconfig(?:[.][a-z-]+)?[.]json$/.test(name));
  assert.deepEqual(new Set(inputs.keys()), new Set(configs), "Check the tsc -p targets in package.json");
  const expected = new Set(roles.keys());
  const all = new Set([...expected, ...generated]);
  const check = (actual, wanted, label) => {
    for (const path of actual) assert.ok(wanted.has(path), label + " has unregistered module " + path);
    for (const path of wanted) assert.ok(actual.has(path), label + " is missing " + path);
  };
  check(new Set(disk), all, "src (see tests/architecture.mjs)");
  check(new Set(bundled), all, "tsconfig build inputs");
  check(new Set(packaged), expected, "scripts/files.txt");
  assert.equal(packaged.length, expected.size, "Duplicate src entry in scripts/files.txt");
  assert.deepEqual(modules.composition, ["content"]);
  console.log(roles.size, "handwritten modules,", generated.size, "generated files,", inputs.size, "bundles");
});

const dom = new Set([
  "document",
  "window",
  "HTMLElement",
  "Element",
  "Node",
  "querySelector",
  "querySelectorAll",
  "getElementById",
  "dataset",
  "classList",
  "getComputedStyle",
]);
const platform = new Set(["browserAPI", "extensionApi", "chrome"]);
const graphics = new Set(["Renderer", "WebGL2RenderingContext", "WebGLRenderingContext"]);
const writes = new Set([
  "Preferences",
  "PlaybackStore",
  "StateWriter",
  "patch",
  "createParameterCommands",
  "createFilterCommands",
  "createPowerController",
  "createSwitchGuard",
]);
const privileged = new Map([
  ["indexedDB", "src/import-store.ts"],
  ["fetch", "src/shader-assets.ts"],
]);

function allowed(role, path, id) {
  if (id === "localStorage" || id === "sessionStorage") return false;
  if (privileged.has(id)) return privileged.get(id) === path;
  if (platform.has(id)) return ["composition", "platform", "page"].includes(role);
  if (graphics.has(id))
    return ["composition", "runtime", "graphics"].includes(role) || path === "src/benchmark.ts";
  if (dom.has(id)) return !["model", "catalog", "platform"].includes(role);
  if (writes.has(id)) return !["view", "catalog", "graphics"].includes(role);
  return true;
}

function inspect(unit, checker) {
  const path = local(unit.fileName);
  const role = roles.get(path);
  assert.ok(role, "Missing module role for " + path);
  function visit(node) {
    const computed =
      ts.isStringLiteralLike(node) &&
      ts.isElementAccessExpression(node.parent) &&
      node.parent.argumentExpression === node;
    if (ts.isIdentifier(node) || computed) {
      const id = node.text;
      // The glare style called "window" is a data key, not a reference to the global.
      const dataKey = id === "window" && ts.isPropertyAssignment(node.parent) && node.parent.name === node;
      const constructsRenderer =
        id === "Renderer" &&
        role !== "composition" &&
        (ts.isNewExpression(node.parent) ||
          (ts.isPropertyAccessExpression(node.parent) && ts.isNewExpression(node.parent.parent)));
      if (constructsRenderer || (!dataKey && !allowed(role, path, id))) {
        const line = unit.getLineAndCharacterOfPosition(node.getStart(unit)).line + 1;
        assert.fail(path + ":" + line + " (" + role + ") must not depend on " + id);
      }
      // Resolve unqualified calls across the shared namespace. Type references are harmless.
      if (
        (role === "model" || role === "catalog") &&
        id !== "RetroCrt" &&
        !ts.isTypeNode(node.parent) &&
        !ts.isQualifiedName(node.parent)
      ) {
        for (const origin of checker.getSymbolAtLocation(node)?.declarations ?? []) {
          const other = local(origin.getSourceFile().fileName);
          if (roles.get(other) === "view")
            assert.fail(path + " reads a view implementation: " + id + " in " + other);
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(unit);
}

for (const [config, { fileNames, options }] of inputs) {
  test("module boundaries in " + config, () => {
    const program = ts.createProgram(fileNames, options);
    const checker = program.getTypeChecker();
    for (const name of fileNames) {
      if (generated.has(local(name))) continue;
      const unit = program.getSourceFile(name);
      assert.ok(unit, "Cannot inspect " + name);
      inspect(unit, checker);
    }
  });
}
