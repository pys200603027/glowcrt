"""Package only reviewed paths. Run via npm run pack:local."""
import hashlib
from pathlib import Path
import json
import re
from zipfile import ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
out = root / "dist"
out.mkdir(exist_ok=True)
package = json.loads((root/"package.json").read_text())
version = package["version"]
if not re.fullmatch(r"[0-9]+(?:\.[0-9]+){2}", version):
    raise SystemExit("Invalid package version")
prefix = f"GlowCRT-v{version}"
source_name = prefix + "-source.zip"
extension_name = prefix + ".zip"
if re.findall(r"GlowCRT-[^\s]+-source\.zip", (root/"NOTICE").read_text()) != [source_name]:
    raise SystemExit(f"Update NOTICE to name the matching source archive: {source_name}")
files = (root/"scripts/files.txt").read_text().splitlines()
generated = ["extension/"+name for name in (
    "manager.js", "content.js", "popup.js", "help.js", "import-worker.js",
    "LICENSE.txt", "NOTICE.txt", "PRIVACY.txt")]
required = {s for s in files if s.startswith("extension/")} | set(generated)
actual = {p.relative_to(root).as_posix() for p in (root/"extension").rglob("*")
          if p.is_file() and p.name != ".DS_Store"}
if actual != required:
    raise SystemExit(f"Unexpected extension inventory: {actual ^ required}")
if files != sorted(set(files)):
    raise SystemExit("Keep scripts/files.txt sorted and unique")
for folder in ("src","tests","scripts","docs",".github"):
    for path in (root/folder).rglob("*"):
        if not path.is_file() or "__pycache__" in path.parts or path.name == ".DS_Store":
            continue
        rel = path.relative_to(root).as_posix()
        if rel in {"src/resource-details.generated.ts","src/backup-ranges.generated.ts"}:
            continue
        if rel not in files:
            raise SystemExit(f"Review new source path: {rel}")
for pattern in ("*.json","*.mjs","*.md",".editorconfig",".gitignore",".gitattributes","LICENSE","NOTICE"):
    for path in root.glob(pattern):
        if path.is_file() and path.name not in files:
            raise SystemExit(f"Review new project file: {path.name}")
lines = []
for filename, names in [(source_name, files), (extension_name, required)]:
    archive = out / filename
    with ZipFile(archive, "w") as z:
        for key in sorted(names):
            p = root / key
            if not p.is_file() or p.resolve() != p or '..' in p.parts or not p.is_relative_to(root):
                raise ValueError(key)
            name = 'glowcrt/'+key if filename == source_name else key.removeprefix("extension/")
            info = ZipInfo(name, (2026,1,1,0,0,0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, p.read_bytes())
    with ZipFile(archive) as built:
        paths = {"glowcrt/" + key if filename == source_name else key.removeprefix("extension/"): key
                 for key in names}
        if sorted(built.namelist()) != sorted(paths):
            raise SystemExit(f"Unexpected archive entries in {filename}")
        for entry, key in paths.items():
            if built.read(entry) != (root / key).read_bytes():
                raise SystemExit(f"Archive content mismatch: {entry}")
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    lines.append(f"{digest}  {archive.name}\n")
(out/"SHA256SUMS").write_bytes("".join(lines).encode("ascii"))
print("".join(lines))
