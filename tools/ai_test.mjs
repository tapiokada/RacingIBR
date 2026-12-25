import { LAYOUTS } from '../src/data/map.js';
import { CoursePath, resolveWalls } from '../src/physics/track.js';
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { setAiLevel } from '../src/ai.js';
import { raceBattleAI } from '../src/modes/rivalbattle.js';
if (process.env.LEVEL) setAiLevel(process.env.LEVEL); // AI レベル（easy|mid|pro）
const dt=1/500;
// 乱数（ミス・ペースのばらつき）は種で固定する（SEED=2 などで変える）。以前は毎回変わり、壁の接触の回数が同じ版でも 0〜600 と大きくぶれていた
function seedRandom(seed) { let a = seed >>> 0; Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// 失敗の基準（ミスなし）：1 周で壁に触れたコマ（1/500 秒）が WALL_MAX を超えたら失敗（ヘアピンの立ち上がりで反対側の壁へ振られる・突っ込むのを見逃さない）。
// 例外（WALL_EXC）：理由のわかっているもの（コース:車 → 上限）
const WALL_MAX = 20;
const WALL_EXC = {};
let bad = [];
for (const L of LAYOUTS.filter((l) => !l.course.touge && !l.course.circuit && (!process.env.ONLY || l.key.startsWith(process.env.ONLY)))) {
  const path = new CoursePath(L);
  const row=[L.key.padEnd(11), 'len', path.length.toFixed(0)+'m'];
  for (const id of (process.env.CARS ? process.env.CARS.split(',') : ['86-GR','WRX-IMP','RS-RS'])) {
    const car = new Vehicle(buildSpec(id, stockEquip(id)), {auto:true});
    const p = path.posAt(0,0); car.place(p.x,p.z,p.h,0);
    seedRandom(+(process.env.SEED || 1));
    const ai = raceBattleAI(car, path, { id: '-', skill: 0.9, margin: 0.8, calm: 1 }, { heat: false }); if (!process.env.MISTAKES) ai.mistakeRate = 0; /* 街のバトルの相手と同じ AI */ // ミス（わざと突っ込む・開けすぎる）は入れない：ラインと目標速度だけで壁に当たらないかを見る。MISTAKES=1 で入れる（基準は当てない）
    let aiT=1/60, t=0, dist=0, hits=0, last=0, lap=null, prevS=0;
    while(t<400){
      if ((aiT += dt) >= 1 / 60) { ai.update(aiT, []); aiT = 0; } car.step(dt); hits += resolveWalls(car, path.corridor)>0?1:0; t+=dt;
      const pr = path.project(car.x,car.z,ai.hint); 
      let ds = pr.s-prevS; if (ds<-path.length/2) ds+=path.length; if(ds>path.length/2) ds-=path.length; dist+=ds; prevS=pr.s;
      if (dist>=path.length){lap=t;break;}
    }
    row.push(`${id}:${lap?lap.toFixed(1)+'s':'DNF('+(dist|0)+')'} wall${hits}`);
    const lim = WALL_EXC[`${L.key}:${id}`] ?? WALL_MAX;
    if (!lap || hits > lim) bad.push(`${L.key} ${id}: ${lap ? '' : '完走できない '}壁 ${hits}（上限 ${lim}）`);
  }
  console.log(row.join(' '));
}
if (bad.length && !process.env.NOFAIL && !process.env.MISTAKES) { console.error('AI の壁の接触が多い:\n  ' + bad.join('\n  ')); process.exit(1); }
