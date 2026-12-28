// Perturb the built DOM templates in a throwaway directory, before binding any listeners.
import { mkdtempSync, readFileSync, writeFileSync, rmSync, cpSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const dir = mkdtempSync(join(tmpdir(), "retrocrt-view-"));
try {
  cpSync("extension", dir, { recursive: true });
  function alter(name, pattern, replacement) {
    const file = join(dir, name);
    const original = readFileSync(file, "utf8");
    const modified = original.replace(pattern, replacement);
    assert.notEqual(modified, original, "Update the structural fixture for " + name);
    writeFileSync(file, modified);
  }
  alter(
    "content.js",
    /(<button [^>]*data-dir="-1"[^>]*>.*?<\/button>)([\s\S]*?)(<button [^>]*data-dir="1"[^>]*>.*?<\/button>)/,
    "$3$2$1",
  );
  alter("popup.js", /\$\{row\("osdTime"\)\}/, "");
  alter("popup.html", /<div id="filters"[^>]*><\/div>/, '<div style="display:contents">$&</div>');
  alter("popup.html", /<b data-source-count><\/b>/g, "<span data-source-count></span>");
  alter(
    "popup.html",
    /<strong id="current-name"[^>]*>[^<]*<\/strong>/,
    '<span style="display:contents">$&</span>',
  );
  execFileSync(process.execPath, ["tests/browser.mjs"], {
    stdio: "inherit",
    env: { ...process.env, SHOTS: "", STRUCTURAL_PROBE: "1", TEST_EXTENSION: dir },
  });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
