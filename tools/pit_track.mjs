// pit_photo.py 用：コースの中心線（s, x, z, 接線, 半幅）を s0〜s1（負＝ゴール手前）で書き出す
import { CIRCUITS } from '../src/physics/circuit.js';
const [id, a, b] = process.argv.slice(2); const C = CIRCUITS[id], L = C.length;
const s0 = +(a ?? (C.data.pit ? C.data.pit[0] - 350 : -500)), s1 = +(b ?? (C.data.pit ? C.data.pit[1] + 450 : 500));
const pts = [];
for (let i = 0; i < C.n; i++) { let s = C.s[i]; if (s > L / 2) s -= L; if (s >= s0 - 4 && s <= s1 + 4) pts.push([s, C.x[i], C.z[i], C.tx[i], C.tz[i], C.hw[i]]); }
pts.sort((p, q) => p[0] - q[0]);
console.log(JSON.stringify({ id, origin: C.data.origin || C.data.origin, s0, s1, pts }));
