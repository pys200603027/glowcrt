import { readdirSync, readFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const read = (path) => readFileSync(path, "utf8");
const python = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
execFileSync(python, ["-X", "utf8", "scripts/grain.py"], { stdio: "inherit" });
for (const name of readdirSync("src", { recursive: true })) {
  if (!name.endsWith(".ts") || name.endsWith(".generated.ts")) continue;
  assert.match(name.split(/[\\/]/).at(-1), /^[a-z][a-z0-9]*(-[a-z0-9]+)*\.ts$/, "Use kebab-case: " + name);
}
const manifest = JSON.parse(read("extension/manifest.json"));
const pkg = JSON.parse(read("package.json"));
assert.equal(manifest.version, pkg.version);
assert.equal(pkg.license, "GPL-3.0-only");
assert.equal(manifest.manifest_version, 3);
assert.deepEqual(manifest.permissions, ["storage", "activeTab"]);
assert(!manifest.host_permissions && !manifest.optional_host_permissions && !manifest.optional_permissions);
assert.equal(manifest.content_scripts.length, 1);
const [inject] = manifest.content_scripts;
assert.deepEqual(inject.matches, [
  "https://www.bilibili.com/video/*",
  "https://www.bilibili.com/bangumi/play/*",
]);
const files = new Set([
  manifest.background.service_worker,
  manifest.options_page,
  manifest.action.default_popup,
  ...inject.js,
  ...inject.css,
  ...Object.values(manifest.icons),
  ...Object.values(manifest.action.default_icon),
]);
for (const path of files) {
  const full = "extension/" + path;
  assert(statSync(full).size > 0, full);
  if (path.endsWith(".js")) execFileSync(process.execPath, ["--check", full]);
  if (path.endsWith(".html"))
    for (const [, ref] of read(full).matchAll(/(?:href|src)="([^"#]+)(?:#[^"]*)?"/g)) files.add(ref);
}
for (const name of ["LICENSE", "NOTICE", "PRIVACY"])
  assert.equal(read("extension/" + name + ".txt"), read(name === "PRIVACY" ? "PRIVACY.md" : name));
console.log("Checked manifest, page references, JS syntax and notices:", files.size, "files");
