// レーシングタイヤ（スリック）の温度と摩耗（耐久レースのタイヤマネジメント）
// ・各輪のトレッド温度：タイヤが滑る仕事（縦・横のすべり速度×力）と転がりのヒステリシスで温まり、走行風で冷える。
//   冷えているとグリップが低い（蛇行して温める）。適温の範囲で最大、熱すぎるとまた下がる。
// ・摩耗：温まっている（ある程度以上の温度の）ときに、すべりの仕事に比例して減る。熱すぎると減りが速い。
//   残り 30% を切るとグリップが急に落ち、0% ではほとんどグリップしない。
// ・コンパウンド：ソフトは温まりやすくグリップが高いが減りが速い。ハードはその逆。
export const AMBIENT = 25; // 外気・冷えたタイヤの温度 [°C]
export const COMPOUNDS = {
  soft: { key: 'S', name: 'ソフト', color: '#ff3b3b', lo: 70, hi: 95, heat: 1.08, wear: 1.7 },
  medium: { key: 'M', name: 'ミディアム', color: '#ffd400', lo: 80, hi: 105, heat: 1.0, wear: 1.5 },
  hard: { key: 'H', name: 'ハード', color: '#f2f2f2', lo: 88, hi: 115, heat: 0.95, wear: 1.1 },
  // ウェット（ライセンス試験の雨のレース）：溝で水をはけるので濡れた路面でグリップが高い。乾いた路面ではグリップが低く、減りが速い
  // （路面とのグリップの倍率は src/license/engine.js の weatherK。温度の範囲は広く、乾いた路面での減りは wearDry 倍）
  wet: { key: 'W', name: 'ウェット', color: '#2f8cff', lo: 62, hi: 160, heat: 0.9, wear: 1.3, wearDry: 3.5 },
};
const HEAT_CAP = 3200; // トレッドの熱容量 [J/°C]（1輪）
const HEAT_K = 0.72; // すべりの仕事のうちトレッドの温度になる割合
// 転がりのヒステリシスの発熱（荷重×速さあたり）と摩耗の係数。以前は足回りの計算の振動（レースタイヤの車が直線で揺れていた）の
// すべりで余計に温まり・減っていたので、振動を直したときに、お手本 AI の走りで温度（3周目に 90〜105°C）と減り（つくばで1周 約2%）が
// 以前と同じくらいになるように 0.004 → 0.008、0.35e-7 → 0.63e-7
const HYST_K = 0.008;
const WEAR_K = 0.63e-7; // 摩耗：すべりの仕事 1J あたりの減り（ミディアム基準。ソフト・ハードは wear 倍）
// タイヤマネジメントの難易度（プレイヤーの車だけ。共通設定 tireMgmt）：
//  hard＝すべりの仕事で減る（リアル）。normal＝hard の前輪の減りを 15% 減らす（キー操作の切りすぎの分）。
//  easy＝実際に出ている力から見積もった仕事で減る（切りすぎ・空転・ロックに影響されない。熱すぎによる減りの増加もなし）
export const TIRE_MODES = ['easy', 'normal', 'hard'];
export const TIRE_MODE_NAME = { easy: 'Easy（簡易）', normal: 'Normal', hard: 'Hard（リアル）' };
const NORMAL_FRONT = 0.85;
const EASY_K = 0.55; // Easy の見積もりの倍率（お手本の AI の走りで hard と同じくらい減るように）
const COLD_GRIP = 0.62; // 外気温のときのグリップ倍率
// 車の重さによるタイヤの大きさ：1輪の静的荷重がこの値 [N]（86-GR 程度）のタイヤを基準に、
// 重い車ほどタイヤが大きく（熱容量・放熱が荷重に比例）、温度は車種によらず同じくらいになる。
// 摩耗は荷重の 0.4 乗で増える（重い車ほど減りは速いが、荷重に比例するほどではない）
const FZ_REF = 3300;
const WEAR_LOAD = 0.4;

const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

export class RaceTires {
  // life：各輪の残り [0..1] の配列（ストーリーではガレージの車に保存され、そのまま書き換わる）
  constructor(compound, life = null) {
    this.compound = compound;
    this.c = COMPOUNDS[compound] || COMPOUNDS.medium;
    this.life = life || [1, 1, 1, 1];
    this.wearK = 1; // 減りの倍率（コーナリング重視のチューン：data/tune86.js の wearK。Vehicle が諸元から入れる）
    this.T = [AMBIENT, AMBIENT, AMBIENT, AMBIENT];
    this.grip = [COLD_GRIP, COLD_GRIP, COLD_GRIP, COLD_GRIP];
    this.update();
  }

  // 温度によるグリップ倍率
  tempGrip(T) {
    const c = this.c;
    if (T < c.lo) return COLD_GRIP + (1 - COLD_GRIP) * smooth((T - AMBIENT) / (c.lo - AMBIENT));
    if (T > c.hi) return Math.max(0.72, 1 - 0.008 * (T - c.hi));
    return 1;
  }

  // 摩耗によるグリップ倍率：残り30%までは少しずつ、それより下は急に落ちる
  wearGrip(l) {
    if (l > 0.3) return 1 - 0.06 * (1 - l) / 0.7;
    return 0.4 + 0.54 * smooth(l / 0.3);
  }

  update() { for (let i = 0; i < 4; i++) this.grip[i] = this.tempGrip(this.T[i]) * this.wearGrip(this.life[i]); }

  // P：各輪のすべりの仕事率 [W]、Fz：荷重 [N]、v：車速 [m/s]、fz0：各輪の静的荷重 [N]（タイヤの大きさの基準）
  // wearK：摩耗の倍率（ARCADE の「タイヤの摩耗 OFF」で 0。省略で 1）
  step(dt, P, Fz, v, fz0 = null, mode = 'hard', E = null, wearK = 1) {
    const easy = mode === 'easy' && E;
    const c = this.c;
    const h0 = 6 + 1.0 * Math.abs(v); // 冷却 [W/°C]（基準の大きさのタイヤ）
    for (let i = 0; i < 4; i++) {
      const T = this.T[i];
      const k = fz0 ? Math.max(0.5, fz0[i] / FZ_REF) : 1; // タイヤの大きさ
      // 適温の上限を超えると、すべりの熱は熱いトレッドより路面・カーカスへ多く逃げ、放熱も強くなる
      // （1点の温度モデルが青天井に上がらないように。滑らせ続けても 130〜140°C 程度で頭打ち）
      const over = Math.max(0, T - c.hi);
      const h = h0 * k * (1 + over / 40), cap = HEAT_CAP * k;
      const q = (P[i] * HEAT_K * c.heat) / (1 + over / 30) + HYST_K * Math.max(0, Fz[i]) * Math.abs(v); // すべり＋転がりのヒステリシス
      this.T[i] = T + ((q - h * (T - AMBIENT)) / cap) * dt;
      // 摩耗：温まっているほど（60°C〜適温の下限で増え、上限を超えるとさらに増える）
      const hot = smooth((T - 60) / (c.lo - 60)) * (T > c.hi && !easy ? 1 + 0.02 * (T - c.hi) : 1);
      const W = easy ? E[i] * EASY_K : P[i] * (mode === 'normal' && i < 2 ? NORMAL_FRONT : 1);
      if (hot > 0 && W > 0 && wearK > 0) this.life[i] = Math.max(0, this.life[i] - W * WEAR_K * c.wear * (c.wearDry && this.dry ? c.wearDry : 1) * hot * Math.pow(k, WEAR_LOAD - 1) * this.wearK * wearK * dt);
    }
    this.update();
  }

  // ピットで履き替えた新品：タイヤウォーマーで温めてある（適温の下限の 10°C 下）
  warm() { this.T.fill(this.c.lo - 10); this.update(); return this; }

  // 走って温まった状態（予選の走り出し）：適温の範囲の下の方
  hot() { this.T.fill(Math.min(this.c.lo + 5, this.c.hi)); this.update(); return this; }

  avgLife() { return (this.life[0] + this.life[1] + this.life[2] + this.life[3]) / 4; }
}

// ストリートタイヤ（温度の計算をしないタイヤ）の摩耗。ARCADE の「タイヤの摩耗 ON」と、第五部より前の耐久レース（全車。B9）で使う。
// レーシングタイヤと同じすべりの仕事に比例した減り方（温まり具合は考えない。ミディアムと同じくらいの減り）と、同じグリップの落ち方。
// お手本 AI の走りで 1分に約 1.5〜2.2%（つくば・鈴鹿・富士・SUGO。重い車・パワーのある車ほど速い）→ 残り30%（グリップが急に落ちる所）まで
// 約 32〜47分。1時間耐久では普通に走って1回の交換、24分耐久では交換なしで走りきれる。
// タイヤマネジメントの難易度（mode）はレーシングタイヤと同じ（normal＝前輪の減り −15%、easy＝力から見積もった仕事）
// life：各輪の残りの配列（省略時は新品）。ストーリーの耐久ではガレージの車の rec.tireLife[タイヤのパーツ] をそのまま渡す
// （レーシングタイヤと同じ置き場所。走った分の減りがそのままガレージに残る。save.js の tireLife）
export class StreetWear {
  constructor(life = null) {
    this.street = true;
    this.c = { key: 'N', name: 'ストリート', color: '#cfd6e0', lo: -1e9, hi: 1e9 };
    this.life = life || [1, 1, 1, 1];
    this.T = [AMBIENT, AMBIENT, AMBIENT, AMBIENT];
    this.grip = [1, 1, 1, 1];
  }

  // 温度は計算しない（RaceAI がレーシングタイヤと同じ式で読むので 1 を返す）
  tempGrip() { return 1; }
  wearGrip(l) { return RaceTires.prototype.wearGrip(l); }

  step(dt, P, fz0 = null, wearK = 1, mode = 'hard', E = null) {
    const easy = mode === 'easy' && E;
    for (let i = 0; i < 4; i++) {
      const k = fz0 ? Math.max(0.5, fz0[i] / FZ_REF) : 1;
      const W = easy ? E[i] * EASY_K : P[i] * (mode === 'normal' && i < 2 ? NORMAL_FRONT : 1);
      if (W > 0 && wearK > 0) this.life[i] = Math.max(0, this.life[i] - W * WEAR_K * COMPOUNDS.medium.wear * Math.pow(k, WEAR_LOAD - 1) * wearK * dt);
      this.grip[i] = this.wearGrip(this.life[i]);
    }
  }

  avgLife() { return (this.life[0] + this.life[1] + this.life[2] + this.life[3]) / 4; }
}
