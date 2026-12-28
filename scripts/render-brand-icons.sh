#!/bin/sh
set -eu
brand="$(dirname "$0")/../extension/assets/brand"
for size in 16 32 48 128; do
  source="$brand/glowcrt-icon.svg"
  if [ "$size" = 16 ]; then source="$brand/glowcrt-small.svg"; fi
  sips -s format png -z "$size" "$size" "$source" --out "$brand/glowcrt-$size.png"
done
