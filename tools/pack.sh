#!/bin/sh
# Compresses the models from Blender for the web. Needs: npm i -g @gltf-transform/cli
set -e
cd "$(dirname "$0")/.."
for f in tools/out/*_raw.glb tools/out/in_*.glb; do
  n=$(basename "$f" .glb); n=${n%_raw}
  gltf-transform meshopt "$f" "engine/assets/$n.glb" --level medium
done
