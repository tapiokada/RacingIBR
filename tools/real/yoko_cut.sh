#!/bin/sh
# 南横浜の道を建物に合わせて仕上げる（道か建物を変えたら、毎回ここだけ動かす）：建物の「切る前の版」の並びのまま、いまの道に重なる所だけ切り、付録の並びを合わせる
# usage: sh tools/real/yoko_cut.sh <切る前の yokohama.js> <切る前の yokohama_real.js> <作業場所> [地面・木・店を借りる付録.js]
# 道は src/data/yokohama.js の今の道。建物だけを切る前の版から入れ直してから切るので、何度動かしても同じ結果になる
set -e; F=$1; R=$2; W=$3; X=$4; T=$(dirname "$0"); D=src/data/yokohama.js
node -e 'const fs=require("fs"),rd=(f)=>{const t=fs.readFileSync(f,"utf8"),i=t.indexOf("export default")+15;return [t.slice(0,i),JSON.parse(t.slice(i).trim().replace(/;$/,""))]};const [h,a]=rd(process.argv[1]),b=rd(process.argv[2])[1];a.buildings=b.buildings;fs.writeFileSync(process.argv[1],h+JSON.stringify(a)+";\n")' "$D" "$F"
node "$T/yoko_ramps.mjs" "$W/ramps.json"; python3 "$T/clip.py" "$D" --strip "$W/ramps.json" --over "$T/yoko_net.json" --list "$W/cut.json"; node "$T/align.mjs" "$F" "$R" "$D" src/data/yokohama_real.js $X
node "$T/yoko_roof.mjs" "$F" "$D" src/data/yokohama_real.js
python3 "$T/drop_empty.py" "$D" src/data/yokohama_real.js; node "$T/pack_small.mjs" src/data/yokohama_real.js  # 空きの番号を詰めて、付録を小さく
