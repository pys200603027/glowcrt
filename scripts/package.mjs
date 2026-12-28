import { execFileSync } from "node:child_process";
execFileSync(
  process.env.PYTHON || (process.platform === "win32" ? "python" : "python3"),
  ["-X", "utf8", "scripts/pack.py"],
  { stdio: "inherit" },
);
