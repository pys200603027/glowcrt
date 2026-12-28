"""Generate the seamless, high-pass 128x128 molded-plastic microtexture."""
import re
import sys
from base64 import b64decode, b64encode
from pathlib import Path
from random import Random

SIZE = 128
rng = Random(0xB32E17)
base = [[rng.randrange(256) for _ in range(SIZE)] for _ in range(SIZE)]


def cell(tile, x, y):
    return tile[y % SIZE][x % SIZE]


def byte(value):
    return max(0, min(255, round(value)))


def height(x, y):
    center = cell(base, x, y)
    neighbors = sum(cell(base, x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
    local = center - neighbors / 4
    return byte(128 + local * 0.65 + max(0, center - 202) * 0.34)


micro = [[height(x, y) for x in range(SIZE)] for y in range(SIZE)]
pixels = bytearray()
for y in range(SIZE):
    for x in range(SIZE):
        dx = cell(micro, x + 1, y) - cell(micro, x - 1, y)
        dy = cell(micro, x, y + 1) - cell(micro, x, y - 1)
        roughness = 128 + (micro[y][x] - 128) * 0.32 + (rng.randrange(256) - 128) * 0.34
        pixels.extend((micro[y][x], byte(128 + dx * 0.64), byte(128 + dy * 0.64), byte(roughness)))



# Check the dimensions and payload, independent of line wrapping or indentation.
if "--print" in sys.argv:
    print(b64encode(pixels).decode("ascii"))
else:
    source = (Path(__file__).resolve().parents[1] / "src/bezel-material.ts").read_text(encoding="utf-8")
    texture = re.search(
        r"export\s+const\s+bezelGrainR2\s*=\s*\{\s*size\s*:\s*(\d+)\s*,\s*"
        r"""bytes\s*:\s*(['"])([A-Za-z0-9+/=]+)\2\s*,?\s*\}""",
        source,
    )
    if not texture or int(texture[1]) != SIZE or b64decode(texture[3], validate=True) != pixels:
        raise SystemExit("Embedded grain differs from the procedural material.")
