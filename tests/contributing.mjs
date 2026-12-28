import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { posix } from "node:path";
import test from "node:test";

const read = (file) => readFileSync(file, "utf8");
const shipped = new Set(read("scripts/files.txt").trim().split(/\r?\n/));
const docs = [...shipped].filter((path) => path.endsWith(".md"));
const pkg = JSON.parse(read("package.json"));
const isChinese = (path) => path.startsWith("docs/zh-CN/") || path.endsWith(".zh-CN.md");
const guides = [
  "README.md",
  "CONTRIBUTING.md",
  "CODING-STANDARDS.md",
  ...docs.filter((path) => path.startsWith("docs/") && !isChinese(path) && path !== "docs/BRAND.md"),
];
const pairs = new Map(
  guides.map((path) => [
    path,
    path.startsWith("docs/") ? path.replace(/^docs\//, "docs/zh-CN/") : path.replace(/\.md$/, ".zh-CN.md"),
  ]),
);

test("tool entry points and contributor guides share the root instructions", () => {
  assert.ok(shipped.has("AGENTS.md"));
  assert.match(read("CLAUDE.md"), /^@AGENTS\.md$/m);
  for (const path of [
    "README.md",
    "README.zh-CN.md",
    "CONTRIBUTING.md",
    "CONTRIBUTING.zh-CN.md",
    ".github/copilot-instructions.md",
  ]) {
    const ref = posix.relative(posix.dirname(path), "AGENTS.md");
    assert.ok(read(path).includes("](" + ref + ")"), path + " must link to AGENTS.md");
  }
  for (const path of ["CLAUDE.md", ".github/copilot-instructions.md", ".github/pull_request_template.md"]) {
    assert.ok(shipped.has(path), "Missing contributor file: " + path);
  }
});

// The guides use inline links and simple, unique heading anchors.
function localLinks(path, text) {
  const links = [];
  for (const [, ref] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(?:https?:|mailto:)/.test(ref)) continue;
    const [file, anchor] = ref.split("#");
    links.push({ target: file ? posix.join(posix.dirname(path), file) : path, anchor });
  }
  return links;
}

test("local Markdown links and heading anchors resolve in the source archive", () => {
  for (const path of docs) {
    for (const { target, anchor } of localLinks(path, read(path))) {
      const found = target.endsWith("/")
        ? [...shipped].some((file) => file.startsWith(target))
        : shipped.has(target);
      assert.ok(found && existsSync(target), path + " links to a missing path: " + target);
      if (!anchor) continue;
      const headings = [...read(target).matchAll(/^#{1,6} (.+)$/gm)].map(([, heading]) =>
        heading.trim().toLowerCase().replaceAll(" ", "-"),
      );
      assert.ok(headings.includes(anchor), path + " links to a missing heading: " + target + "#" + anchor);
    }
  }
});

function guideBody(path, other) {
  assert.ok(shipped.has(path), "Missing guide: " + path);
  const [title, navigation, ...blocks] = read(path)
    .trim()
    .split(/\r?\n\r?\n/);
  assert.match(title, /^# /, path);
  const ref = posix.relative(posix.dirname(path), other);
  const label = isChinese(path) ? "English" : "简体中文";
  assert.ok(navigation.includes("[" + label + "](" + ref + ")"), "Missing language switch: " + path);
  const text = blocks.join("\n\n");
  if (isChinese(path)) assert.match(text, /\p{Script=Han}/u, path);
  else assert.match(text, /[a-z]{3}/i, path);
  return text;
}

test("guides and decisions pair both languages, examples and linked resources", () => {
  assert.deepEqual(new Set(docs.filter(isChinese)), new Set(pairs.values()));
  for (const [en, zh] of pairs) {
    const a = guideBody(en, zh);
    const b = guideBody(zh, en);
    assert.equal(b.split("\n\n").length, a.split("\n\n").length, "Check missing paragraphs in " + zh);
    const structure = /^(?:#+ |[|] |[0-9]+\. |- )/gm;
    assert.deepEqual(b.match(structure), a.match(structure), "Check headings, tables and lists in " + zh);
    const examples = /```[^]*?```|`[^`\n]+`/g;
    assert.deepEqual(b.match(examples)?.sort(), a.match(examples)?.sort(), "Check code examples in " + zh);
    const expected = localLinks(en, a).map(({ target }) => pairs.get(target) ?? target);
    assert.deepEqual(
      localLinks(zh, b).map(({ target }) => target),
      expected,
      "Check local links in " + zh,
    );
  }
});

test("shared notices, pull request template and changelog entries keep both languages", () => {
  for (const path of ["PRIVACY.md", "SECURITY.md", "docs/BRAND.md"]) {
    const [intro, en, zh] = read(path).split(/^## (?:English|简体中文)\s*$/m);
    assert.ok(intro.includes("(#english)") && intro.includes("(#简体中文)"), path);
    assert.match(en, /[a-z]{3}/i, path);
    assert.match(zh, /\p{Script=Han}/u, path);
    assert.equal(zh.trim().split(/\r?\n\r?\n/).length, en.trim().split(/\r?\n\r?\n/).length, path);
  }
  for (const line of read(".github/pull_request_template.md").split(/\r?\n/)) {
    if (line.startsWith("- [ ]")) assert.match(line, /[a-z].*\p{Script=Han}/u, line);
  }
  const entries = read("CHANGELOG.md")
    .split(/^### .+$/m)
    .slice(1);
  assert.ok(entries.length > 0);
  for (const entry of entries) {
    assert.match(entry, /^- [A-Za-z]/m);
    assert.match(entry, /^- \p{Script=Han}/mu);
  }
});

test("both issue templates offer English and Chinese instructions", () => {
  for (const name of ["bug_report", "feature_request"]) {
    const path = ".github/ISSUE_TEMPLATE/" + name + ".md";
    assert.ok(shipped.has(path), path);
    const text = read(path);
    for (const key of ["name", "about"]) {
      const line = text.split("\n").find((item) => item.startsWith(key + ":"));
      assert.ok(line && /[a-z].*\p{Script=Han}/u.test(line), path + " " + key);
    }
    const headings = text.split("\n").filter((line) => line.startsWith("## "));
    assert.ok(headings.length > 0, path);
    for (const line of headings) assert.match(line, /[a-z].*\p{Script=Han}/u, path);
  }
});

test("documented npm scripts exist and release references match the build", () => {
  for (const path of docs) {
    for (const [, name] of read(path).matchAll(/\bnpm run ([\w:-]+)/g)) {
      assert.ok(Object.hasOwn(pkg.scripts, name), path + " references unknown script: " + name);
    }
  }
  const notice = read("NOTICE");
  const prefix = "GlowCRT-v" + pkg.version;
  assert.deepEqual(notice.match(/GlowCRT-\S+-source\.zip/g), [prefix + "-source.zip"]);
  for (const path of ["README.md", "README.zh-CN.md"]) {
    for (const file of [prefix + ".zip", prefix + "-source.zip", "SHA256SUMS"]) {
      assert.ok(read(path).includes(file), path + " must distinguish both downloads and their checksums");
    }
  }
  assert.ok(notice.startsWith("GlowCRT " + pkg.version + "\n"));
  for (const path of ["README.md", "README.zh-CN.md", "PRIVACY.md", "CHANGELOG.md"]) {
    const current = read(path).match(/\bv?(\d+\.\d+\.\d+)\b/)?.[1];
    assert.equal(current, pkg.version, "Check version in " + path);
  }
});

test("brand assets and public names match without changing the backup schema", () => {
  const manifest = JSON.parse(read("extension/manifest.json"));
  assert.equal(manifest.name, "GlowCRT");
  assert.equal(manifest.action.default_title, manifest.name);
  assert.deepEqual(manifest.icons, manifest.action.default_icon);
  for (const size of [16, 32, 48, 128]) {
    const png = readFileSync("extension/" + manifest.icons[size]);
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
  for (const file of ["popup.html", "manager.html", "help.html"]) {
    assert.match(read("extension/" + file), /<title>GlowCRT/);
  }
  for (const locale of ["en", "zh_CN", "zh_TW"]) {
    const dictionary = JSON.parse(read("extension/_locales/" + locale + "/messages.json"));
    assert.ok(dictionary.toggleFilter.message.includes(manifest.name));
  }
  assert.match(read("src/backup.ts"), /format: "RetroCRT"/);
  assert.match(read("src/backup.ts"), /doc.format === "RetroCRT"/);
});
