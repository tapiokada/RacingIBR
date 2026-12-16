// 耐久レースのドライバーの体力と、ぶつけたときの車の損傷（第五部。レース仕様の 86 のチューンの「安定性重視」で軽くなる：data/tune86.js）
// 体力：自分が運転している間に減り（横G が大きいほど速く）、交代したドライバー（ゼロ）が走っている間に戻る。
//   STAMINA.slow を下回ると、ハンドル・ペダルの操作に遅れが出る（遅れは体力が減るほど大きい）。STAMINA.shaky を下回ると手元が震える
//   減り方 ×spec.fatigueK
// 損傷：壁に強く当たる（速度の変化 DAMAGE.dv m/s 超）と増え、グリップが落ちる（最大 DAMAGE.grip）。ピット作業で直る。×spec.dmgK
// 状態 c = { sta, dmg }（素の値だけ。ライセンス試験の中断セーブに入る）
export const STAMINA = { drain: 0.6, gK: 0.4, rest: 8, slow: 60, shaky: 25 }; // drain・gK：毎分（横G 1G あたり gK）、rest：毎分
export const DAMAGE = { dv: 3, k: 0.03, grip: 0.08 };
export const newCond = () => ({ sta: 100, dmg: 0 });

// 運転している間（dt 秒）
export function drainStamina(c, dt, car) {
  const g = Math.min(1.6, Math.abs(car.speed * car.w) / 9.81);
  c.sta = Math.max(0, c.sta - ((STAMINA.drain + STAMINA.gK * g) / 60) * dt * (car.spec.fatigueK || 1));
}
// 休んでいる間（交代したドライバーが走っている間。sec 秒）
export function restStamina(c, sec) { c.sta = Math.min(100, c.sta + (STAMINA.rest / 60) * sec); }

// 体力が落ちたときの操作の遅れ・震え（session.fatigueFilter から。car.input を書き換える）
export function fatigueFilter(c, car, dt, t) {
  if (c.sta >= STAMINA.slow) { car.fatLag = null; return; }
  const f = 1 - c.sta / STAMINA.slow; // 0〜1
  const a = Math.min(1, (26 - 21 * f) * dt); // 体力 60 で遅れ 0.04 秒、0 で 0.2 秒くらい
  const L = (car.fatLag ||= { steer: car.input.steer || 0, throttle: car.input.throttle || 0, brake: car.input.brake || 0 });
  for (const k of ['steer', 'throttle', 'brake']) { L[k] += ((car.input[k] || 0) - L[k]) * a; car.input[k] = L[k]; }
  if (c.sta < STAMINA.shaky) car.input.steer = Math.max(-1, Math.min(1, car.input.steer + Math.sin(t * 7.3) * Math.sin(t * 2.9) * 0.03 * (1 - c.sta / STAMINA.shaky)));
}

// 壁に当たったとき（e.impactDv：session.js が記録する速度の変化）。戻り値：損傷が増えたら増えた量
export function hitDamage(c, car, dv) {
  if (!(dv > DAMAGE.dv)) return 0;
  const add = Math.min(0.5, (dv - DAMAGE.dv) * DAMAGE.k * (car.spec.dmgK || 1));
  c.dmg = Math.min(1, c.dmg + add);
  applyDamage(c, car);
  return add;
}
export function applyDamage(c, car) { car.dmgGrip = 1 - DAMAGE.grip * (c.dmg || 0); }
export function repairDamage(c, car) { c.dmg = 0; applyDamage(c, car); }

// HUD の1行（体力・損傷）
export function condText(c) {
  const s = Math.round(c.sta), warn = c.sta < STAMINA.slow;
  return `<span class="${warn ? 'behind' : ''}">体力 ${s}%${c.sta < STAMINA.shaky ? '（限界）' : warn ? '（疲れ）' : ''}</span>${c.dmg > 0.005 ? `　<span class="behind">損傷 ${Math.round(c.dmg * 100)}%</span>` : ''}`;
}
