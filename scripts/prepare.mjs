import { copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const python = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
execFileSync(python, ["-X", "utf8", "scripts/build-resource-details.py"], { stdio: "inherit" });
for (const [source, target] of [
  ["LICENSE", "LICENSE"],
  ["NOTICE", "NOTICE"],
  ["PRIVACY.md", "PRIVACY"],
])
  copyFileSync(source, "extension/" + target + ".txt");
