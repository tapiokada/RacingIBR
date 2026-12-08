// ピットロードの位置を国土地理院の道路縁（experimental_fgd z18 の RdEdg）から調べる
// usage: node tools/pit_survey.mjs <circuit> [s0 s1]   → tools/pit/<circuit>_rdedg.json（キャッシュ）と
//        scratch の SVG（横軸＝コース上の距離 s、縦軸＝中心線からの横位置 lat。右＝正）
// ホームストレート付近の道路縁をコースの中心線に射影して、コースの右側に並行する別の道（ピットロード）の
// 縁の横位置と、コースから分かれる所・合流する所の s を読む
import fs from 'fs';
import { CIRCUITS } from '../src/physics/circuit.js';
const id = process.argv[2];
const C = CIRCUITS[id], D = C.data, L = C.length;
const [LAT0, LON0] = D.origin;
const KX = Math.cos((LAT0 * Math.PI) / 180) * 111320, KZ = 110574;
const s0 = +(process.argv[3] ?? (D.pit ? D.pit[0] - 350 : -500)), s1 = +(process.argv[4] ?? (D.pit ? D.pit[1] + 450 : 500));
const idx = []; for (let i = 0; i < C.n; i++) { let s = C.s[i]; if (s > L / 2) s -= L; if (s >= s0 && s <= s1) idx.push(i); }
let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
for (const i of idx) { minX = Math.min(minX, C.x[i]); maxX = Math.max(maxX, C.x[i]); minZ = Math.min(minZ, C.z[i]); maxZ = Math.max(maxZ, C.z[i]); }
const pad = 90; minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
const lon = (x) => LON0 + x / KX, lat = (z) => LAT0 - z / KZ;
const tx = (lo) => Math.floor(((lo + 180) / 360) * 2 ** 18);
const ty = (la) => { const r = (la * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** 18); };
const cache = `tools/pit/${id}_rdedg.json`;
let lines;
if (fs.existsSync(cache)) lines = JSON.parse(fs.readFileSync(cache));
else {
  lines = [];
  for (let x = tx(lon(minX)); x <= tx(lon(maxX)); x++) for (let y = ty(lat(minZ)); y <= ty(lat(maxZ)); y++) {
    const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/experimental_fgd/18/${x}/${y}.geojson`);
    if (!r.ok) continue;
    const j = await r.json();
    for (const f of j.features) {
      if (f.properties.class !== 'RdEdg') continue;
      const ls = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const l of ls) lines.push({ t: f.properties.type, p: l.map(([lo, la]) => [+((lo - LON0) * KX).toFixed(2), +(-(la - LAT0) * KZ).toFixed(2)]) });
    }
  }
  fs.writeFileSync(cache, JSON.stringify(lines));
}
// 中心線へ射影（区間内の最寄り）
const proj = (x, z) => {
  let best = null;
  for (let k = 0; k < idx.length - 1; k++) {
    const i = idx[k], j = idx[k + 1];
    const ax = C.x[i], az = C.z[i], dx = C.x[j] - ax, dz = C.z[j] - az, l2 = dx * dx + dz * dz;
    let t = ((x - ax) * dx + (z - az) * dz) / l2; t = Math.max(0, Math.min(1, t));
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (!best || d < best.d) { let s = C.s[i] + Math.sqrt(l2) * t; if (s > L / 2) s -= L; const side = Math.sign(-(C.tz[i]) * (x - px) + C.tx[i] * (z - pz)) || 1; best = { d, s, lat: d * side, i }; }
  }
  return best;
};
// 右ベクトル r=(-tz, tx)? 符号を確かめるため、コースの右側の縁（hw）が正に出るかを見る
const out = [];
for (const L0 of lines) {
  let prev = null;
  for (let k = 0; k < L0.p.length; k++) {
    const [x, z] = L0.p[k]; const q = proj(x, z);
    const ok = q && Math.abs(q.lat) < 80 && q.s > s0 + 5 && q.s < s1 - 5;
    if (ok && prev) out.push([prev.s, prev.lat, q.s, q.lat, L0.t]);
    prev = ok ? q : null;
  }
}
const W = 1600, H = 700, sx = (s) => ((s - s0) / (s1 - s0)) * W, sy = (l) => H / 2 - l * 4;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>`;
for (let l = -80; l <= 80; l += 10) svg += `<line x1="0" x2="${W}" y1="${sy(l)}" y2="${sy(l)}" stroke="${l ? '#eee' : '#bbb'}"/><text x="2" y="${sy(l) - 2}" font-size="10">${l}</text>`;
for (let s = Math.ceil(s0 / 50) * 50; s <= s1; s += 50) svg += `<line y1="0" y2="${H}" x1="${sx(s)}" x2="${sx(s)}" stroke="${s ? '#eee' : '#f88'}"/><text y="${H - 3}" x="${sx(s) + 2}" font-size="10">${s}</text>`;
const ep = idx.map((i) => { let s = C.s[i]; if (s > L / 2) s -= L; return [s, C.hw[i], C.runR[i], C.runL[i]]; });
svg += `<polyline fill="none" stroke="#0a0" stroke-width="2" points="${ep.map(([s, h]) => `${sx(s)},${sy(h)}`).join(' ')}"/>`;
svg += `<polyline fill="none" stroke="#0a0" stroke-width="2" points="${ep.map(([s, h]) => `${sx(s)},${sy(-h)}`).join(' ')}"/>`;
svg += `<polyline fill="none" stroke="#f80" stroke-width="1" points="${ep.map(([s, h, r]) => `${sx(s)},${sy(h + r)}`).join(' ')}"/>`;
for (const [a, b, c, d, t] of out) if (Math.abs(c - a) < 40) svg += `<line x1="${sx(a)}" y1="${sy(b)}" x2="${sx(c)}" y2="${sy(d)}" stroke="${t === '真幅道路' ? '#00f' : '#c0c'}" stroke-width="1.5"/>`;
svg += '</svg>';
fs.writeFileSync(process.env.OUT || `/tmp/pit_${id}.svg`, svg);
console.log(id, 'L', L.toFixed(0), 's', s0, s1, 'lines', lines.length, 'segs', out.length, 'pit', D.pit, 'stand', D.stand);
