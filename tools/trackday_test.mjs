// 走行会に来るライバルの選び方（src/data/trackday.js）
import { trackdayRivals } from '../src/data/trackday.js';
import { STORY_RACE_LAYOUTS } from '../src/data/map.js';
import { ALL_RIVALS, isBoss } from '../src/data/rivals.js';
import { rivalOpen } from '../src/data/storyparts.js';
import { RIVAL_RACE_KIT } from '../src/data/racecar.js';
import { rivalRating } from '../src/data/rivalmeta.js';
import { newGameState } from '../src/save.js';
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const st = (ids) => { const s = newGameState(); for (const id of ids) s.defeated[id] = 1; s.wins = ids.length; return s; };
const city = ALL_RIVALS.filter((r) => ['west', 'east'].includes(r.area)).map((r) => r.id), all = ALL_RIVALS.map((r) => r.id);
for (const [n, s] of [['始めたばかり', st([])], ['街の半分', st(city.filter((id) => !isBoss(id)).slice(0, 12))], ['全員を倒した', st(all)]]) for (const L of STORY_RACE_LAYOUTS) {
  const P = trackdayRivals(s, L.key, 800);
  if (!(P.length >= 1 && P.length <= 10 && P.every((r) => rivalOpen(s, r)) && P.every((r) => !isBoss(r.id) || s.defeated[r.id]))) ok(false, `${n}・${L.key}：${P.map((r) => r.id)}`);
}
ok(true, `3つの進み具合×${STORY_RACE_LAYOUTS.length}コース：1人以上来る・会える相手だけ`);
ok(!trackdayRivals(st(city.filter((id) => !isBoss(id))), 'tsukuba_2000', 1300).some((r) => r.id === 'zero'), 'ゼロは、街で倒すまで来ない');
ok(trackdayRivals(st(all), 'nring_gp', 900).every((r) => r.area === 'nring') && trackdayRivals(st(all), 'yk_gp_f', 900).every((r) => r.area === 'yokohama') && trackdayRivals(st(all), 'ama_sakabe_f', 900).every((r) => r.area === 'amagasaki'), 'ニュル・横浜GP・SAKABE は、その土地の相手');
ok(trackdayRivals(st(all), 'suzuka_gp', 900).every((r) => r.area !== 'nring'), '国内のサーキットに、ドイツの相手は来ない');
const mean = (a) => a.reduce((x, r) => x + rivalRating(r), 0) / a.length, lo = mean(trackdayRivals(st(all), 'fuji_gp', 700)), hi = mean(trackdayRivals(st(all), 'fuji_gp', 1500));
ok(lo < 850 && hi > 1200, `自分の車に近い強さの相手が来る（戦闘力 700 → 平均 ${lo.toFixed(0)}、1500 → ${hi.toFixed(0)}）`);
ok(trackdayRivals(st(all), 'fuji_gp', 1500, RIVAL_RACE_KIT).length === 10, 'レース用の装備でも選べる');
console.log(bad ? `失敗 ${bad}` : 'すべて OK'); process.exit(bad ? 1 : 0);
