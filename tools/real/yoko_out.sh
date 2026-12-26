#!/bin/sh
# 南横浜の書き出し：buildings.py yoko（切る前の建物）→ 付録 → 道に重なる所を切る → 付録の並びを合わせる。道の形を変えたときは clip から、切る前の版に対して動かし直す
# usage: sh tools/real/yoko_out.sh <切る前の yokohama.js（buildings.py が書いた物）> <作業場所>
set -e; F=$1; W=$2; R=$(dirname "$0")
python3 "$R/pack.py" yoko; cp src/data/yokohama_real.js "$W/yokohama_real_full.js"
cp "$F" "$W/yokohama_cut.js"; node "$R/clip_segs.mjs" "$F" "$W/yokohama_seg.js"; python3 "$R/clip.py" "$W/yokohama_seg.js" --list "$W/cut.json"; node "$R/clip_segs.mjs" --back "$W/yokohama_seg.js" "$W/yokohama_cut.js"
node "$R/align.mjs" "$F" "$W/yokohama_real_full.js" "$W/yokohama_cut.js" src/data/yokohama_real.js
python3 "$R/drop_empty.py" "$W/yokohama_cut.js" src/data/yokohama_real.js; cp "$W/yokohama_cut.js" src/data/yokohama.js; node "$R/pack_small.mjs" src/data/yokohama_real.js
