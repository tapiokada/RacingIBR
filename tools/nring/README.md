# ニュルブルク山地サーキット（実在のニュルブルクリンク）の元データ

- `de-20832.geojson`：Nordschleife の中心線。OpenStreetMap relation 38566 の raceway 53本を時計回りにつないだもの（区間ごとの OSM width タグ付き）。出典 GitHub prozac0401/WebSim `evolving_vehicles_2/data/osm/de-20832.geojson`。© OpenStreetMap contributors（ODbL）
- `tum_gp.geojson`：GP コース周辺の raceway（GP コース・24時間レース用バリアント・F1 シケイン・北コースへの連絡路など）。overpass で 2020-01 に書き出したもの。出典 GitHub TUMFTM/laptime-simulation `opt_raceline/input/centerlines/Nuerburgring.geojson`。© OpenStreetMap contributors（ODbL）
- 標高タイルはリポジトリに入れていません：AWS Terrain Tiles（`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/{x}/{y}.png`、x 8505〜8511・y 5528〜5535）を `terr/14_{x}_{y}.png` として置き、`python3 tools/nring_data.py <このフォルダ> src/data/nring.js`
