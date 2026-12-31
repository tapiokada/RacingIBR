// ライセンス試験（TEAM OVERTAKE：ニュル24h 出場までの道のり）
// 実在の制度をモチーフにしたゲーム独自の試験。実際の資格取得条件を再現したものではない。
// 段階（STAGES）ごとに試験（TESTS）があり、全試験をブロンズ以上で合格するとその段階のライセンスを取得。
// STEP1〜8（国内B → … → NLS参戦 → ニュル24h出場）を実装。
// ゴールドの基準：AI で走る試験は、超級（車の限界から曲がれる速度とブレーキポイントを計算した走り。ultraAny）が試験の車で同じ条件で走った記録（tools/license_cal.mjs）。
// 燃料・タイヤ・ペースの管理の試験（demoPlan: false）は、以前の超級の走り（計算した目標速度を使わない）で決めた記録。
// 決めた経路をなぞる試験（停止・スラローム・ジムカーナ・ピット）は、経路のお手本の攻め具合（demo）を合格できる限界まで上げた記録（tools/license_route_opt.mjs）。
// 展開で記録が変わる試験（A-08・IC-06・DPN-04）は、ほかの車の位置・速さを少しずらした数回の中央値（SEEDS=7 node tools/license_cal.mjs）。ブロンズは B15 の前より厳しくしない（PRE_B15_BRONZE）。
// 物理の版 3（純正タイヤの見直し・荷重感度・車ごとの足回りの形）のあとに全試験を測り直した。ブロンズは測り直す前より厳しくしない（PRE_PV3_BRONZE）。
// DPN-04 は 21 回（SEEDS=21）を走らせ、ゴールド＝中央値（221.43 秒。21 回の範囲 217.4〜225.1 秒・全回合格）・シルバー＝ゴールド＋3.5%・ブロンズ＝ゴールド＋10%。
// 以前はシルバー＋0.8%・ブロンズ＝B15 の前の 328.4 秒（＋48%）の引き継ぎで、間が詰まりすぎ・開きすぎていた。DPN-04 だけ上の2つの表のブロンズを当てない（取ったメダルは記録に残る）

import { CARS } from './cars.js';
import { RACE_KIT } from './racekit.js';
import { PHYS_VER, oldRule } from './physver.js';

export const LICENSE_CAR = '86-GR'; // 試験車両：ノーマル GR86（固定性能。チューニング・セッティングは使わない）
export const LICENSE_LAYOUT = 'tsukuba_2000';
export const INSTRUCTOR = '篠原 教官';
// 試験車両：normal＝ノーマル GR86、race＝GR86 レース仕様（レーシングタイヤ ミディアム＋レース用のサスペンション・ブレーキ・マフラー・エアロ。セッティングはレース用サスペンションの初期値）、
// fast＝上位クラスの車（997 GT3 にレーシングタイヤ。国際C-C の青旗の試験）
// ルーカスの父の E30 の24時間仕様のカラーリング（ゼッケン24。北コースのフリー走行・走行適性試験）
export const BMW_LIVERY = { num: '24', team: 'EIFEL CLASSIC', main: 'HARTMANN', sponsors: ['EIFEL CLASSIC', 'HARTMANN'] };
export const CAR_DEFS = {
  normal: { carId: LICENSE_CAR, parts: {}, name: 'ノーマル GR86' },
  race: { carId: LICENSE_CAR, parts: { tire: 'tire_race_m', ...RACE_KIT }, name: 'GR86 レース仕様' },
  race_s: { carId: LICENSE_CAR, parts: { tire: 'tire_race_s', ...RACE_KIT }, name: 'GR86 レース仕様（ソフトタイヤ）' },
  fast: { carId: 'GT3-997', parts: { tire: 'tire_race_m', ...RACE_KIT }, name: '上位クラス（997 GT3）' }, // GT3 もレース用の4点（GR86 よりコーナーでも速いまま）
  // ニュル走行適性試験（N-01〜11）：ルーカスの父の E30 の24時間仕様（借り物。nrcars.js の北コースのフリー走行と同じ車）。
  // 24時間を走った車のセッティングのまま（GR86 のときの安定寄りのセッティングを足すと、お手本 AI がカルッセルの進入で外へはらんだ）
  nring: { carId: 'E30-325', color: 0xeaeaea, livery: BMW_LIVERY, parts: { engine: 'eng_s14_24h', ...RACE_KIT, tire: 'tire_race_m', transmission: 'tm_close' }, name: 'ルーカスの BMW（E30 24時間仕様）' },
};
export function carDef(key = 'normal') { const d = CAR_DEFS[key] || CAR_DEFS.normal; return { carId: d.carId, equipped: { ...CARS[d.carId].stock, ...d.parts }, name: d.name, chassis: d.chassis || null, chassisDesc: d.chassisDesc || '', color: d.color ?? null, livery: d.livery || null }; }
// 試験車両のセッティング（純正の足回りではセッティング画面で変えられない項目を、試験用に直接変える）。spec を書き換えて返す
export function licenseChassis(spec, ch) {
  if (!ch) return spec;
  if (ch.brakeBias != null) spec.brakeBias = ch.brakeBias;
  if (ch.toeR != null) spec.susp.toeR = ch.toeR;
  if (ch.liftR != null) spec.clR += ch.liftR; // 後輪の揚力を減らす（＝後ろのダウンフォースを足す）
  if (ch.lsdDecR != null && spec.diffR) spec.diffR = { ...spec.diffR, dec: ch.lsdDecR / 75 };
  return spec;
}
export const testCar = (t) => carDef(t.car);
export const testLayoutKey = (t) => t.layout || LICENSE_LAYOUT;

export const STAGES = [
  { id: 'B', name: '国内Bライセンス', theme: '競技規則・基本知識', ready: true, unlock: '首都高（C1・新環状）・南横浜エリア、ジムカーナ・サーキットトライアル・公認スピード競技（準備中）', venue: 'つくば山麓サーキット' },
  { id: 'A', name: '国内Aライセンス', theme: 'サーキット走行技術', ready: true, need: 'B', unlock: '国内公認レース・ワンメイクレース・国内耐久レース', venue: 'つくば山麓サーキット TC2000' },
  { id: 'R', name: '国内公認レース参戦', theme: '対車両戦闘・レース実績', ready: true, need: 'A', races: 5, unlock: '国際C-Cライセンスの受験資格', venue: '国内のサーキットレース（車・コース自由）' },
  { id: 'IC', name: '国際C-Cライセンス', theme: '高度な運転技術・競技実績', ready: true, need: 'R', unlock: '対応する海外レース・ニュル競技走行資格への挑戦', venue: '鈴鹿（GR86 レース仕様）' },
  { id: 'N', name: 'ニュルブルクリンク走行適性試験', theme: 'コース習熟・安全管理', ready: true, need: 'IC', unlock: 'DMSB Permit Nordschleife（ニュル競技走行資格）への挑戦', venue: 'ニュルブルクリンク 北コース（ルーカスの BMW・E30 24時間仕様）' },
  { id: 'DPN', name: 'DMSB Permit Nordschleife', theme: 'ニュルでの競技走行・実績', ready: true, need: 'N', unlock: 'Permit A：NLS（SP3・SP4 クラス）への参戦資格', venue: 'ニュルブルクリンク 24時間耐久コース（GR86 レース仕様）',
    // 段階で昇格：DPN-01〜05 で Permit C、DPN-06〜09 で Permit B、DPN-10 で Permit A（＝この段階の取得）
    tiers: [{ id: 'C', n: 5, name: 'Permit C', unlock: '夜間・ウェット・部分的な降雨・車両トラブルの試験（DPN-06〜09）' }, { id: 'B', n: 9, name: 'Permit B', unlock: '最終試験 DPN-10 ニュルブルクリンク混走試験' }] },
  { id: 'E', name: '耐久レース模擬訓練（国内）', theme: '耐久の管理能力', ready: true, need: 'A', unlock: 'TEAM OVERTAKE のニュル遠征メンバーの選考基準', venue: 'つくば・富士（GR86 レース仕様）' },
  { id: 'NLS', name: 'NLS参戦', theme: '実戦での耐久レース能力証明', ready: true, need: 'DPN', unlock: 'ニュル24h 出場資格（STEP8）', venue: 'ニュルブルクリンク 24時間耐久コース（GR86 レース仕様・SP3 クラス）' },
  { id: '24H', name: 'ニュル24h出場', theme: '最終目標', ready: true, need: 'NLS', unlock: 'TEAM OVERTAKE の目標達成（エンディング）', venue: 'ニュルブルクリンク 24時間耐久コース（GR86 レース仕様・SP3 クラス）' },
];

// 各段階の試験数（全63試験。全試験ゴールドで隠し称号）
export const STAGE_TEST_COUNT = { B: 6, A: 10, R: 0, IC: 12, N: 11, DPN: 10, E: 10, NLS: 2, '24H': 2 };
export const TOTAL_TESTS = Object.values(STAGE_TEST_COUNT).reduce((a, b) => a + b, 0);
export const HIDDEN_TITLE = 'パーフェクト・ライセンス';

// メダル判定：time（少ないほど良い）／score（多いほど良い）／err（停止位置の誤差。少ないほど良い）
// 境界値はゲーム用の暫定値（車両物理・AI の速さに合わせて調整）
const T = (gold, silver, bronze) => ({ type: 'time', gold, silver, bronze });
const SZ = 'suzuka_gp'; // 国際C-C の会場：鈴鹿
const NR = 'nring_24h'; // ニュルの試験の会場：24時間耐久コース（北コースの区間・1周。GP のピットを使う試験も）
// 北コースの区間タイム（ゴールド＝超級のお手本・シルバー＋3%・ブロンズ＋7%）
const NT = (g) => T(g, +(g * 1.03).toFixed(1), +(g * 1.07).toFixed(1));
// DMSB Permit の試験（ゴールド＝超級のお手本・シルバー＋4%・ブロンズ＋10%）
const DT = (g) => T(g, +(g * 1.04).toFixed(1), +(g * 1.1).toFixed(1));
const DPT = { 'DPN-02': DT(85.64), 'DPN-03': DT(56.39), 'DPN-04': T(221.43, 229.2, 243.6), 'DPN-05': DT(53.81), 'DPN-06': NT(509.84), 'DPN-07': NT(529.2), 'DPN-08': DT(218.58), 'DPN-09': DT(159.46), 'DPN-10': DT(677.64) };
// 耐久適性（つくば・GR86 レース仕様）：ゴールド＝お手本（超級）・シルバー＋2%・ブロンズ＋5%
const EZ = (g) => T(g, +(g * 1.02).toFixed(2), +(g * 1.05).toFixed(2));
const ET = { 'E-01': EZ(66.12), 'E-02': EZ(68.47), 'E-03': EZ(68.47), 'E-04': EZ(71.85), 'E-05': EZ(69.2), 'E-06': EZ(69.28), 'E-07': EZ(443.22), 'E-08': EZ(362.0), 'E-09': EZ(505.84) }; // 超級のお手本（tools/license_cal.mjs）
const EFUEL = 4.3; // E-04 の燃料 [L]（全開で8周に足りない量。tools/license_cal.mjs で確かめた値）
// NLS（24時間耐久コース）：start は控えの列（コントロールラインの手前 1.5km）。グリッド 26台（自分のクラス）＋混走 34台
const NLS_L = 25251;
// お手本：24h コースの 16km 付近の右コーナー手前で姿勢を乱しやすいので少し抑える（NLS・DPN-10。車同士の当たり判定を長方形にしてから 16.25km まで崩れたので範囲を広げた）
const NR_DEMO_ZONES = [{ from: 15700, to: 16400, k: 0.88 }];
const NLS_FUEL = 20; // スタート時の燃料 [L]（4周には足りない。1回は給油が要る）
function NLS_RACE(id, name, o, pass, brief) {
  return {
    id, stage: 'NLS', name, kind: 'nls', layout: NR, car: 'race', laps: 4, fuel: NLS_FUEL, pits: true, change: true, minStops: 1, raceRules: true, warnMax: 4, final: id === 'NLS-02',
    short: o.weather ? '4周：クラス13位以内・ピット＋ドライバー交代・重大事故/違反なし' : '4周を完走：ピット＋ドライバー交代・重大事故/違反なし',
    pass, brief,
    grid: { n: 26, me: 15, s0: NLS_L - 1500, row: 20, lat: 0, v: 80, level: 'super', skills: [0.93, 0.92, 0.91, 0.94, 0.9, 0.92], boost: 0.85, margin: 1.2, car: 'race', lod: true, pitT: 75, pitLaps: 3, cls: 'SP3' },
    start: { grid: true, v: 80 }, formation: { v: 80, green: NLS_L - 300 },
    field: [
      { n: 14, name: 'GT3', role: 'fast', car: 'fast', level: 'super', skill: 0.97, margin: 1.5, bold: true },
      { n: 20, name: 'V3', role: 'slow', car: 'normal', level: 'super', skill: 0.9, boost: 0.85, vmax: 175, margin: 1.2 },
    ],
    fieldGap: { front: 900, back: 2500 },
    blueMax: 8, blueHold: true, faultContact: true, lapped: 'hold', ghost: 'none',
    ...(o.demoSkill ? { demoSkill: o.demoSkill } : {}),
    demoZones: NR_DEMO_ZONES, demoClose: true, // demoClose：レース用パーツ4点でブレーキが遅くなり、1.6km 付近で前の GT3 に追突した（遠くから減速する）
    weather: o.weather, demoPit: o.demoPit || [{ lap: 2, liters: 16, change: 1, compound: 'medium' }],
    medal: { type: 'pos', gold: 8, silver: o.silver, bronze: o.bronze }, // ゴールド：超級のお手本（第1戦 クラス10位・第2戦 12位。足回りの振動を直したあと。展開で大きく変わる）と同じくらい
  };
}
// ニュル24h（STEP8）：予選（Top-Qualifying 風の1周アタック）と決勝（24時間を10周に短縮）
// 決勝のスタートは 15:30、1周 2.4時間（10周で 24時間）。夜は 21:30〜05:00 ごろ（3〜6周目）。夜中に雨（5周目の途中から7周目の初めまで）
const H24Q = 618.16; // 予選のゴールド：超級のお手本の1周（tools/license_cal.mjs。B15 のあと 10:11.312、物理の版 3 のあと 10:18.160）
export const H24 = { classN: 16, start: 15.5, perLap: 2.4 };
// 予選のタイム → 決勝のクラスのグリッド：ほかのクラスの車の予選タイムを「お手本（ゴールド）の 1.004 倍から 0.6% 刻み」とみなし、その中の順位
export function h24Grid(qual, gold) {
  if (qual == null || !gold) return null;
  let n = 1; for (let k = 0; k < H24.classN - 1; k++) if (gold * (1.004 + 0.006 * k) < qual) n++;
  return n;
}
// E-09 の無線の指示（周の初めに出る。time・liters はお手本の記録から）
const ERADIO = [
  { lap: 2, type: 'push', time: 71.0, text: 'プッシュ。この周は {time} 以内で' },
  { lap: 3, type: 'save', liters: 0.56, text: '燃料セーブ。この周の消費を {liters}L 以下に' },
  { lap: 4, type: 'box', text: 'ボックス、ボックス。この周の終わりにピットイン（作業はなしでいい）' },
  { lap: 7, type: 'steady', tol: 0.5, text: 'ペースを一定に。前の周との差を {tol}秒以内に' },
];
// ニュル走行適性試験のゴールド：ルーカスの BMW（E30 24時間仕様）でお手本が走った記録（tools/license_cal.mjs）。GR86 のときは N-01 45.12・N-11 586.58
const NSEC = { 'N-01': NT(35.25), 'N-02': NT(30.98), 'N-03': NT(22.02), 'N-04': NT(26.24), 'N-05': NT(20.28), 'N-06': NT(29.27), 'N-07': NT(20.55), 'N-08': NT(27.12), 'N-09': NT(22.84), 'N-10': NT(53.48), 'N-11': NT(466.24) };

export const TESTS = [
  // ---------------- 国内B ----------------
  { id: 'B-01', stage: 'B', name: '競技規則筆記試験', kind: 'quiz', bank: 'rules', count: 10, pass: '10問中8問正解',
    medal: { type: 'score', gold: 10, silver: 9, bronze: 8 },
    brief: 'サーキットでは、速さより先に規則を覚えることが求められる。走る前に知っておくべきことの確認だ。' },
  { id: 'B-02', stage: 'B', name: 'フラッグの理解', kind: 'quiz', bank: 'flags', count: 10, pass: '10問全問正解（タイムでメダル）',
    medal: { type: 'time', gold: 40, silver: 70, bronze: 600 }, needAll: true,
    brief: '旗はオフィシャルからの唯一の言葉だ。見た瞬間に意味が分からなければ、誰かを危険にさらす。' },
  { id: 'B-03', stage: 'B', name: '発進・加速・停止', kind: 'stop', pass: '70km/h 以上まで加速し、停止枠の中に止まる',
    start: { s: 1990, lat: -2, v: 0 }, box: { s: 2160, lat: -2, len: 5, wid: 3.6 }, minV: 70,
    medal: T(10.72, 12.59, 14.26), ghost: 'route', demo: { aLat: 7.2, aDec: 6.5, aStop: 8.5 },
    brief: 'まっすぐ加速して、決められた枠に止める。簡単そうに見えて、止まる位置を狙えるかで差がつく。' },
  { id: 'B-04', stage: 'B', name: 'スラローム走行', kind: 'slalom', pass: 'パイロンに触れず、左右交互に抜けてゴール',
    start: { s: 1985, lat: 0, v: 0 }, pylons: { s1: 2015, d: 15, n: 8, side0: -1 }, finish: { s: 2154 },
    medal: T(16.31, 19.24, 22.2), ghost: 'route', demo: { aLat: 9, aDec: 7.5, aStop: 6.5 },
    brief: '荷重移動のリズムを体で覚える。パイロンに触れたら失格だ。' },
  { id: 'B-05', stage: 'B', name: 'コーナリング基礎', kind: 'section', pass: 'コースアウトせずに区間を走る（タイムでメダル）',
    start: { s: 1990, lat: 'line', v: 80 }, from: 2010, to: 2124 + 560, noOff: true,
    medal: T(23.8, 27.05, 29.5), ghost: 'ai',
    brief: '1コーナーから S 字まで。白線の内側に車を収めたまま走りきること。' },
  { id: 'B-06', stage: 'B', name: 'ジムカーナ', kind: 'gymkhana', pass: 'スラローム → パイロン周り360°（左回り）→ 停止枠。規定タイム以内（パイロンタッチ1本 +5秒）',
    start: { s: 1975, lat: 0, v: 0 }, pylons: { s1: 2000, d: 14, n: 4, side0: -1 }, turn: { s: 2078, lat: 0, r: 5.5, dir: 1 }, box: { s: 2124 + 72, lat: 0, len: 6, wid: 4 },
    medal: T(23.65, 28.2, 32.1), penalty: 5, ghost: 'route', demo: { aLat: 9.6, aDec: 8.5, aStop: 8.5 },
    brief: 'スラロームからパイロンを左回りで一周し、最後は枠に止める。順番を間違えたらミスコースで失格。' },
  // ---------------- 国内A ----------------
  { id: 'A-01', stage: 'A', name: '高速走行からの制動', kind: 'stop', pass: '100m 看板を 120km/h 以上で通過し、停止枠の中に止まる（中心からの誤差でメダル）',
    start: { s: 1880, lat: 0, v: 95 }, board: { s: 2124 - 45, minV: 120 }, box: { s: 2124 + 55, lat: 0, len: 6, wid: 8 },
    medal: { type: 'err', gold: 0.16, silver: 2, bronze: 3 }, ghost: 'route', demo: { aLat: 7.6, aDec: 6.5, aStop: 8.5 }, // ゴールド：お手本の誤差（B15 のあと 0.16m）。aLat：B15 #24（純正がハイグリップ）のあと 7.2 では最終コーナーの立ち上がりでアクセルが戻って 4速へ上がり、看板を 118km/h で通過して不合格（7.6 で 127km/h・誤差 0.00m）
    brief: 'ホームストレートの全開から、決めた場所にぴたりと止める。ブレーキの踏み始めと抜き方がすべて。' },
  { id: 'A-02', stage: 'A', name: 'ヘアピン攻略', kind: 'section', pass: '第2ヘアピンの区間タイム',
    start: { s: 1000, lat: 'line', v: 105 }, from: 1120, to: 1320, noOff: true, medal: T(9.68, 10.76, 11.24), ghost: 'ai',
    brief: '第2ヘアピンは立ち上がりがバックストレートにつながる。入口で欲張ると出口で全部失う。' },
  { id: 'A-03', stage: 'A', name: 'S字コーナー攻略', kind: 'section', pass: 'S字の区間タイム',
    start: { s: 280, lat: 'line', v: 85 }, from: 360, to: 560, noOff: true, medal: T(6.4, 7.5, 7.89), ghost: 'ai',
    brief: '切り返しで車を落ち着かせられるか。ひとつ目の向きが、ふたつ目の速さを決める。' },
  { id: 'A-04', stage: 'A', name: '高速コーナリング', kind: 'section', pass: 'コースアウトなしで最終コーナーを抜ける（タイムでメダル）',
    start: { s: 1600, lat: 'line', v: 135 }, from: 1680, to: 2040, noOff: true, medal: T(11.64, 13.11, 13.69), ghost: 'ai',
    brief: '速度が高いほど、小さなミスが大きな事故になる。白線の内側で、一番速く。' },
  { id: 'A-05', stage: 'A', name: 'レーシングライン', kind: 'line', pass: '1周の走行評価 80点以上（ラインからのずれ 60%・ペース 40%）',
    start: { s: 1700, lat: 'line', v: 110 }, refLap: 77.5, medal: { type: 'score', gold: 98.9, silver: 90, bronze: 80 }, ghost: 'ai',
    brief: '路面に示したラインをなぞりながら1周。ラインは速さのためだけでなく、周りから予想される走りでもある。' },
  { id: 'A-06', stage: 'A', name: 'ピットイン・アウト', kind: 'pit', pass: 'ピットロード 60km/h 以下・ピット出口の白線を越えない・ピットボックスで停止（2秒）',
    start: { s: 1640, lat: 0, v: 110 }, limit: 60, stopT: 2, finish: { s: 2124 + 300 }, medal: T(49.36, 54.6, 61.58), ghost: 'route', demo: { aLat: 9.6, aDec: 8.5, aStop: 8.5 },
    brief: 'ピットは時間を失う場所であり、人が働く場所でもある。速度制限と白線は絶対だ。リミッターは付いていない。' },
  { id: 'A-07', stage: 'A', name: '黄旗・赤旗への対応', kind: 'flags', pass: '黄旗区間で減速・追い越し禁止、赤旗で減速（80km/h 以下）しピット入口まで',
    start: { s: 1900, lat: 'line', v: 90 }, yellow: { from: 2124 + 340, to: 2124 + 580, k: 0.85 }, red: { at: 2124 + 1400, limit: 80, within: 4, end: 2124 + 1800 },
    slowCar: { s: 2124 + 150, vmax: 55 }, wreck: { s: 2124 + 470, lat: 8.6 }, medal: T(79.0, 83.79, 88.96), demoClose: true, ghost: 'ai',
    brief: '黄旗の先には止まった車がいる。赤旗は「レースを止める」合図だ。速さを競う場面ではない。' },
  { id: 'A-08', stage: 'A', name: '先行車の追い越し', kind: 'overtake', pass: '接触なしで3台を抜く（3周以内）',
    start: { s: 1990, lat: -2, v: 100 }, cars: [{ s: 2124 + 40, lat: 2 }, { s: 2124 + 120, lat: -2 }, { s: 2124 + 240, lat: 2 }], laps: 3,
    medal: T(145.52, 191.49, 219.65), demoMargin: 2.0, ghost: 'ai', // demoMargin：足回りの振動を直したあと 1.6・1.8 は接触（1.4 も合格するが 2.0 の展開が以前に近い）
    brief: '抜くのは速さではなく判断だ。並んだら相手の居場所を残すこと。触れたら失格。' },
  { id: 'A-09', stage: 'A', name: 'サーキット全周走行', kind: 'laps', laps: 1, pass: '1周のタイム（重大なコースアウトは無効）',
    start: { s: 1700, lat: 'line', v: 110 }, medal: T(75.49, 83.63, 86.95), ghost: 'ai', exemptBy: 'circuitLap',
    brief: 'ローリングスタートからコントロールラインを越えた1周を計測する。' },
  { id: 'A-10', stage: 'A', name: '連続周回試験（最終試験）', kind: 'laps', laps: 5, pass: '5周の平均タイム（接触・重大なコースアウト・旗信号違反は失格）',
    start: { s: 1700, lat: 'line', v: 110 }, medal: T(75.51, 83.98, 87.3), ghost: 'ai', final: true,
    brief: 'つくば5周連続アタック。1周の速さではなく、5周続けられる速さを見る。' },
  // ---------------- 国際C-C（鈴鹿・GR86 レース仕様。相手は上級 AI） ----------------
  { id: 'IC-01', stage: 'IC', name: 'スタンディングスタート', kind: 'start', layout: SZ, car: 'race', pass: 'フライングなし・1コーナーを抜けて順位を維持（5番グリッド。タイムでメダル）',
    grid: { n: 8, me: 5, s0: -14, row: 16, lat: 2.8, level: 'pro', skill: 0.95, car: 'race' }, start: { grid: true, v: 0 }, lights: { wait: 1.2 }, check: { s: 900 },
    medal: T(30.72, 32.91, 35.48), ghost: 'ai',
    brief: '5つの赤ランプが消えた瞬間がスタート。動き出しが早ければフライング、遅ければ後ろに飲み込まれる。' },
  { id: 'IC-02', stage: 'IC', name: 'ローリングスタート', kind: 'rolling', layout: SZ, car: 'race', pass: '隊列を守り（80km/h 前後・前と 60m 以内）、コントロールラインまで追い越さない',
    grid: { n: 8, me: 5, s0: 5300, row: 16, lat: 2.8, v: 80, level: 'pro', skill: 0.95, car: 'race' }, start: { grid: true, v: 80 },
    formation: { v: 80, green: 5632, line: 5782 }, check: { s: 5782 + 900 },
    medal: T(30.82, 31.2, 32.6), ghost: 'ai',
    brief: 'グリーンが出ても、コントロールラインを越えるまでは追い越し禁止。隊列のリズムを崩さないこと。' },
  { id: 'IC-03', stage: 'IC', name: 'サイドバイサイド', kind: 'section', layout: SZ, car: 'race', pass: '並走したまま接触せずに S字を抜ける（タイムでメダル）',
    start: { s: 760, lat: -2.8, v: 125 }, cars: [{ s: 760, lat: 2.8, v: 125, level: 'pro', skill: 0.95, vmax: 400, car: 'race', margin: 2.6 }], from: 800, to: 1300, noOff: true, demoMargin: 3.8,
    medal: T(15.49, 16.53, 17.54), ghost: 'ai',
    brief: '隣に車がいるとき、自分のラインは半分しかない。相手の居場所を残して S字を抜ける。' },
  { id: 'IC-04', stage: 'IC', name: 'ブレーキングでの追い越し', kind: 'overtake', layout: SZ, car: 'race', pass: '接触なしで3台を抜く（3周以内）',
    start: { s: 3950, lat: 'line', v: 140 }, cars: [4080, 4200, 4320].map((s, k) => ({ s, lat: k % 2 ? -2 : 2, v: 140, level: 'pro', skill: 0.88, boost: 0.9, vmax: 400, car: 'race' })), laps: 3, clean: true, demoBold: true, demoMargin: 1.2, // B15 の物理の変更のあと 1.0・0.9・1.4 は接触
    medal: T(302.08, 335.39, 370.63), ghost: 'ai',
    brief: 'バックストレートからシケインへ。抜くならブレーキングで、並んだら相手のラインを残すこと。' },
  { id: 'IC-05', stage: 'IC', name: 'ディフェンス', kind: 'defend', layout: SZ, car: 'race', pass: '1周、抜かれずに走る（すぐ後ろに車がいる間、同じ直線でコースの左右を移るのは1回まで）',
    start: { s: 3950, lat: 'line', v: 140 }, cars: [{ s: 3930, lat: 2.5, v: 142, level: 'pro', skill: 0.97, vmax: 400, car: 'race' }, { s: 3905, lat: -2.5, v: 142, level: 'pro', skill: 0.97, vmax: 400, car: 'race' }], finishS: 3950 + 5782,
    medal: T(148.84, 159.83, 167.75), ghost: 'ai',
    brief: '守るのは「位置」であって「進路をふさぐこと」ではない。ラインを変えるのは一度だけだ。' },
  { id: 'IC-06', stage: 'IC', name: '周回遅れの処理', kind: 'overtake', layout: SZ, car: 'race', pass: '接触せずに周回遅れ4台を抜く（2周以内。タイムでメダル）',
    start: { s: 5600, lat: 'line', v: 150 }, cars: [{ s: 5760 }, { s: 6080 }, { s: 6450 }, { s: 6800 }].map((c) => ({ ...c, lat: 0, v: 100, level: 'pro', skill: 0.9, boost: 0.72, margin: 1.2, vmax: 125, car: 'race' })), laps: 2, lapped: true, demoOvt: false, demoSkill: 0.96, // 0.97・0.98 は接触
    medal: T(148.77, 200.11, 222.92), ghost: 'ai',
    brief: '周回遅れの車はこちらを待ってはくれない。どこで抜くかを先に決めて、時間を失わずに抜く。' },
  { id: 'IC-07', stage: 'IC', name: '上位クラス車両への対応', kind: 'blue', layout: SZ, car: 'race', pass: '青旗が出たら進路を譲り（直線ですぐ後ろに付かれたまま 6秒以上ふさがない）、上位クラス5台を先に行かせる',
    start: { s: 3950, lat: 'line', v: 140 }, cars: [60, 140, 230, 330, 430].map((d) => ({ s: 3950 - d, lat: 0, v: 110, /* 150 では 3台目の置き場所（スプーンの途中）で曲がりきれずコース外へ出て、4台目とぶつかった */ level: 'pro', skill: 0.95, vmax: 400, car: 'fast', role: 'fast' })), finishS: 3950 + 5782, blueMax: 6, demoOvt: false, demoSkill: 0.95,
    medal: T(161.83, 191.79, 203.01), ghost: 'ai',
    brief: '上位クラスの車は直線で一気に来る。ラインを外して、抜かせる場所を相手に分かるように示す。' },
  { id: 'IC-08', stage: 'IC', name: 'ウェットコンディション', kind: 'laps', layout: SZ, car: 'race', wet: 0.7, laps: 3, pass: '雨の鈴鹿を3周連続で走る（平均タイム）',
    start: { s: 5400, lat: 'line', v: 100 }, medal: T(161.08, 176.64, 185.52), ghost: 'ai',
    brief: 'タイヤのグリップは晴れの7割。ブレーキを早く、アクセルはゆっくり。3周続けて走りきること。' },
  { id: 'IC-09', stage: 'IC', name: 'タイヤマネジメント', kind: 'laps', layout: SZ, car: 'race_s', laps: 5, tireMin: 0.5, pass: 'ソフトタイヤで5周（平均 2:49 以内）。メダルはタイヤの残り（いちばん減った輪）：GOLD 74%・SILVER 62%・BRONZE 50% 以上',
    start: { s: 5400, lat: 'line', v: 100 }, medal: { type: 'tire', gold: 0.62, silver: 0.54, bronze: 0.42, time: 169 }, ghost: 'ai', // 平均タイムは 169 秒（旧 BRONZE）以内で合格
    brief: 'ソフトタイヤは速いが減りが速い。滑らせない走りで、5周走ってもタイヤを残す。' },
  { id: 'IC-10', stage: 'IC', name: '燃費マネジメント', kind: 'laps', layout: SZ, car: 'race', laps: 5, fuel: 7.5, pass: '決められた燃料で5周を走りきる（平均タイム）',
    start: { s: 5400, lat: 'line', v: 100 }, medal: T(157.93, 163.83, 171.83), ghost: 'ai', demoPlan: false, demoVmax: 165,
    brief: '全開で走ると足りない量だけ積んである。どこでアクセルを戻すかが勝負だ。' },
  { id: 'IC-11', stage: 'IC', name: 'セーフティカー対応', kind: 'sc', layout: SZ, car: 'race', pass: 'SC 中は追い越さない。SC が出てから45秒以内に前の車まで60m以内に追いつき、リスタートのコントロールラインまでその差を保つ。タイムはグリーンから規定の地点（コントロールラインの900m先）まで',
    grid: { n: 8, me: 5, s0: 300, row: 100, lat: 1.5, v: 140, level: 'pro', skill: 0.95, car: 'race' }, start: { grid: true, v: 140 },
    sc: { at: 1350, v: 90, pitIn: 5782 - 505, green: 5782, catchT: 45 }, finishS: 5782 + 900, timeLimit: 420, demoOvt: false, demoSkill: 0.96, demoClose: true, demoMargin: 1.5, // リスタート後の S字で前の車へ追突した（demoClose：近づく前から減速）。demoMargin：物理の版 3 のあと、S字で前の車が横切ってきたのに回避が遅れて追突した（標準 0.8・2.0 は接触、1.4〜1.7 で合格）
    short: 'SC 中は追い越し禁止。45秒以内に前の車まで60m以内に追いつき、リスタートまで保つ',
    medal: T(27.6, 30.23, 32.65), ghost: 'ai',
    brief: 'SC ボードが出たら追い越し禁止。45秒以内に前の車まで60m以内に追いつき（右上に前の車までの距離と残り時間）、リスタートまで離れないこと。SC がピットに入ったらリスタートに備える。' },
  { id: 'IC-12', stage: 'IC', name: '20周模擬レース（最終試験）', kind: 'race', layout: SZ, car: 'race', laps: 20, field: 12, grid: 10, pass: '6位以内・ペナルティなし（ペナルティが付いた時点で失格）。燃料は20Lでスタート（20周には約30L 必要＝給油が1回以上必要）。タイヤは減るほどグリップが落ちる（ライバルも遅くなる）。給油の量・タイヤ交換・ピットの周は自由',
    short: '6位以内・ペナルティなし（付いた時点で失格）。燃料20Lでスタート＝給油が必要',
    raceFuel: 20, aiPit: { from: 6, span: 5 }, // 全車 20L でスタート。ライバルは 6〜10周目のどこかでピットへ（給油＋多くはタイヤ交換）
    medal: { type: 'pos', gold: 1, silver: 3, bronze: 6 }, final: true,
    brief: '鈴鹿20周・12台。10番グリッドから。燃料は半分も積んでいない。いつ入り、何を替えるか。ここまでの全部を、ひとつのレースの中で使う。' },
  // ---------------- ニュルブルクリンク走行適性試験（北コース・ルーカスの BMW（E30 24時間仕様）。区間ごとに覚えてから1周） ----------------
  // コースの距離は 24時間耐久コース（GP のピットストレートから）の s。北コースは s≈4066〜24763
  ...[
    ['N-01', 'ハッツェンバッハ', 4380, 110, 4420, 5760, '中低速の連続コーナー。荷重移動とリズム', '森に入ってすぐの連続コーナー。ひとつ目で乱れたリズムは、最後まで戻らない。'],
    ['N-02', 'フルークプラッツ', 6480, 140, 6520, 8150, '高速のクレスト。車が軽くなる場所での姿勢', '丘を越える瞬間、車は軽くなる。そこでハンドルを切っていれば、着地した先は森だ。'],
    ['N-03', 'フックスレーレ', 9330, 70, 9360, 10320, '急な下りと底のコンプレッション。高速からのブレーキング', '一気に下って底で押しつぶされ、上り返した先で急減速。ブレーキの場所は谷の向こうにある。'],
    ['N-04', 'アデナウアー・フォルスト', 9980, 120, 10020, 11000, '見えないコーナーへの進入。コースの記憶と速度判断', '入口からは出口が見えない。見えてから曲がるのでは遅い。覚えていることを信じて走る。'],
    ['N-05', 'ベルクヴェルク', 13060, 100, 13100, 14150, '上りへつながるコーナー。立ち上がり重視', 'この先は長い上り。コーナーの出口の速度が、そのまま次の1km の速さになる。'],
    ['N-06', 'ケッセルヒェン', 13950, 160, 14000, 15450, '高速の上り区間。高速コーナーの安定性', '谷を駆け上がる高速区間。小さな修正で車を落ち着かせ、アクセルを緩めずに上りきる。'],
    ['N-07', 'カルッセル', 15700, 90, 15750, 16500, 'バンク路面。進入と脱出の姿勢変化', 'コンクリートのバンクに落とし込み、車を預けて回る。入りと出の段差で姿勢を乱さないこと。'],
    ['N-08', 'ブリュンヒェン', 18150, 100, 18200, 19200, '起伏のあるコーナー。トラクションの管理', '下りながら曲がり、上りながら踏む。荷重が抜けた後輪にアクセルを乗せすぎない。'],
    ['N-09', 'プランツガルテン', 19250, 100, 19300, 20450, 'ジャンプと急な荷重変化', '跳ぶ前にまっすぐ、着地してから曲がる。荷重が戻る瞬間を待てるかどうか。'],
    ['N-10', 'デッティンガー・ヘーエ〜ティーアガルテン', 21650, 120, 21700, 24760, '長い直線から高速コーナー。最終区間へのブレーキング判断', '2km の全開のあと、アントニウスブーヘの高速の左、そしてティーアガルテン。最高速からどこで踏むか。'],
  ].map(([id, name, s, v, from, to, pass, brief]) => ({ id, stage: 'N', name, kind: 'section', layout: NR, car: 'nring', pass: `${pass}（コースアウト・壁への接触なし。タイムでメダル）`,
    start: { s, lat: 'line', v }, from, to, noOff: true, medal: NSEC[id], ghost: 'ai', brief })),
  { id: 'N-11', stage: 'N', name: '北コース1周（最終試験）', kind: 'section', layout: NR, car: 'nring', afterAll: true, pass: 'ルーカスの BMW・単独で北コース1周（約20.8km）。コースアウトは3回まで警告（4回目で失格）。壁に当たったら1回で失格',
    start: { s: 4000, lat: 'line', v: 80 }, from: 4066, to: 24763, offWarn: 3, medal: NSEC['N-11'], ghost: 'ai', final: true,
    brief: '区間の全部をつなげる。20.8km、170以上のコーナー。はみ出しは3回まで見逃す。だが、一度でも壁に触れたら、その周回は終わりだ。' },
  // ---------------- DMSB Permit Nordschleife（ニュル24時間耐久コース・GR86 レース仕様。Permit C → B → A） ----------------
  { id: 'DPN-01', stage: 'DPN', name: 'ニュル専用競技規則', kind: 'quiz', bank: 'nring', count: 10, needAll: true, pass: '10問全問正解（解答時間でメダル）',
    medal: T(70, 110, 900), brief: '北コースには北コースの決まりがある。Code 60、混走、夜と雨。走る前に頭に入れておくこと。' },
  { id: 'DPN-02', stage: 'DPN', name: 'Code 60 対応', kind: 'section', layout: NR, car: 'race', pass: 'Code 60 区間（アデナウアー・フォルスト〜メッツゲスフェルト）を 60km/h 以下で走り、区間の中で追い越さない（タイムでメダル）',
    start: { s: 9350, lat: 'line', v: 80 }, from: 9400, to: 11300, zones: [{ type: 'code60', from: 10000, to: 10900 }],
    cars: [{ s: 9500, lat: 0, v: 85, level: 'super', skill: 0.9, boost: 0.9, vmax: 400, car: 'race' }], demoOvt: false,
    medal: DPT['DPN-02'], ghost: 'ai',
    brief: 'フックスレーレを下りきった先に Code 60。紫の「60」の旗が見えたら、区間に入る前に 60km/h まで落としきる。' },
  { id: 'DPN-03', stage: 'DPN', name: '黄旗区間走行', kind: 'section', layout: NR, car: 'race', pass: '黄旗区間で減速し（上限を超えない）、区間の中で追い越さない（タイムでメダル）',
    start: { s: 18150, lat: 'line', v: 100 }, from: 18200, to: 19700, zones: [{ type: 'yellow', from: 18700, to: 19300, k: 0.8 }],
    slowCar: { s: 18420, vmax: 80, v: 80, car: 'normal' }, wreck: { s: 18960, lat: 'edge' }, demoOvt: false,
    medal: DPT['DPN-03'], ghost: 'ai',
    brief: 'ブリュンヒェンは見物客も多い名所で、事故も多い。黄旗の先には止まった車がいる。遅い車がいても、黄旗の中では抜かない。' },
  { id: 'DPN-04', stage: 'DPN', name: 'GT3 混走', kind: 'blue', layout: NR, car: 'race', pass: '上位クラス（GT3）10台に安全に抜かせる（直線ですぐ後ろに付かれたまま 6秒以上ふさがない。接触なし）',
    start: { s: 16500, lat: 'line', v: 120 }, cars: [150, 260, 380, 510, 650, 800, 960, 1130, 1310, 1500].map((d) => ({ s: 16500 - d, lat: 0, v: 110, level: 'super', skill: 0.97, vmax: 400, car: 'fast', role: 'fast', margin: 1.5 })), // bold（並ばれても引かない）だと、ブレーキの直しのあと GT3 がこちらへ寄せてきて接触した
    finishS: 24700, blueMax: 6, blueHold: true, blueYield: true, faultContact: true, demoOvt: false, demoMargin: 2, demoSkill: 0.93, medal: DPT['DPN-04'], ghost: 'ai', // demoSkill：B15（GT3 のブレーキの熱容量）のあと 0.94・0.95 は GT3 と接触、0.93・0.92 は合格。物理の版 3 のあと（接触の責任の判定と、青旗で外側に寄ったまま待つ動きを直した）21 回すべて合格（217.4〜225.1 秒）
    brief: 'GT3 は直線で 40km/h 以上速い。ミラーで早く見つけて、ラインを変えずに、抜ける場所を相手に分かるように走る。' },
  { id: 'DPN-05', stage: 'DPN', name: '下位クラス車両の追い越し', kind: 'overtake', layout: NR, car: 'race', pass: '接触せずに下位クラスの車5台を抜く（ガルゲンコップフ〜GP コースの1コーナー、4.7km 以内。タイムでメダル）',
    start: { s: 20990, lat: 'line', v: 100 }, cars: [21150, 21300, 21450, 21600, 21750].map((s, k) => ({ s, lat: 0, v: 100, level: 'super', skill: 0.9, boost: 0.8, vmax: 120, car: 'normal' })),
    within: 4700, lapped: 'hold', clean: true, demoBold: true, medal: DPT['DPN-05'], ghost: 'ai',
    brief: '下位クラスの車は北コースを走り慣れていないかもしれない。相手から見える場所で、余裕を持って抜くこと。' },
  { id: 'DPN-06', stage: 'DPN', name: '夜間走行', kind: 'section', layout: NR, car: 'race', tier: 'C', night: true, demoBoost: 0.93, pass: '夜の北コースを1周（コースアウト・壁への接触なし。タイムでメダル）',
    start: { s: 4000, lat: 'line', v: 80 }, from: 4066, to: 24763, noOff: true, medal: DPT['DPN-06'], ghost: 'ai',
    brief: 'ヘッドライトが照らすのは 100m 先まで。その先のコーナーは、覚えているかどうかだけだ。' },
  { id: 'DPN-07', stage: 'DPN', name: 'ウェット走行', kind: 'section', layout: NR, car: 'race', tier: 'C', wet: 0.7, pass: '雨の北コースを1周（コースアウト・壁への接触なし。タイムでメダル）',
    start: { s: 4000, lat: 'line', v: 80 }, from: 4066, to: 24763, noOff: true, medal: DPT['DPN-07'], ghost: 'ai',
    brief: '濡れた北コースは、まるで別のコースだ。グリップは晴れの7割。20.8km、一度も気を抜かずに。' },
  { id: 'DPN-08', stage: 'DPN', name: '部分的な降雨', kind: 'section', layout: NR, car: 'race', tier: 'C', pass: 'ところどころ雨の北コース（ハッツェンバッハ〜ブライトシャイト）を、路面に合わせて走る（コースアウト・壁への接触なし）',
    start: { s: 4380, lat: 'line', v: 110 }, from: 4420, to: 13000, noOff: true, rainZones: [{ from: 6350, to: 8250, k: 0.62 }, { from: 9400, to: 11050, k: 0.62 }], demoOvt: false,
    medal: DPT['DPN-08'], ghost: 'ai',
    brief: '北コースは長いので、一方は晴れ、一方は雨ということがよくある。濡れた区間に入る前に、速度を落としておくこと。' },
  { id: 'DPN-09', stage: 'DPN', name: '車両トラブル対応', kind: 'pit', layout: NR, car: 'race', tier: 'C', pass: 'パンクしたら 8秒以内に 80km/h 以下へ落とし、そのままピットへ戻ってボックスに止まる（ピットロード 60km/h 以下）',
    start: { s: 22600, lat: 0, v: 150 }, puncture: { at: 22700, within: 8, limit: 80, wheel: 3, grip: 0.4 }, limit: 60, stopT: 2, finish: { s: 25251 + 300 },
    medal: DPT['DPN-09'], ghost: 'route', demo: { aLat: 7.5, aDec: 7.5, aStop: 8.5 },
    brief: 'デッティンガー・ヘーエの全開の途中で右リアがパンク。速度を落とし、後ろから来る車の邪魔をせずにピットへ帰ってくる。' },
  { id: 'DPN-10', stage: 'DPN', name: 'ニュルブルクリンク混走試験（最終試験）', kind: 'mixed', layout: NR, car: 'race', tier: 'B', laps: 3, final: true,
    demoSkill: 0.98, demoClose: true, demoOvt: false /* ブレーキの坂・横の割合を直したあと、追い抜きの計画で並んだ車へ寄って接触した */, // レース用パーツ4点を付けたあと：遅い車へ速く近づいたら遠くから減速（demoClose）。0.965 はコースアウト、0.975 は接触、0.98 で合格
    short: '60台と3周：平均ラップ・自分に責任のある接触なし・違反なし・補正ラップの差 15秒以内',
    pass: '60台の混走で24時間耐久コースを3周。平均ラップ・自分に責任のある接触なし・規則違反なし（Code 60・黄旗・青旗）・補正ラップ（1kmごとの区間で、規制・青旗・詰まりが2秒以上あった区間をいちばん速い周のタイムに置き換えたラップ）の差 15秒以内',
    start: { s: 25251 - 600, lat: 'line', v: 150 },
    field: [
      { n: 14, name: 'GT3', role: 'fast', car: 'fast', level: 'super', skill: 0.97, margin: 1.5, bold: true },
      { n: 25, name: 'SP3', role: 'same', car: 'race', level: 'super', skill: 0.92, boost: 0.95, margin: 1.2 },
      { n: 20, name: 'V3', role: 'slow', car: 'normal', level: 'super', skill: 0.9, boost: 0.85, vmax: 175, margin: 1.2 },
    ],
    zones: [{ type: 'code60', from: 10000, to: 10900, lap: 2 }, { type: 'yellow', from: 18700, to: 19300, k: 0.8, lap: 3 }],
    blueMax: 8, blueHold: true, spreadMax: 15, faultContact: true, lapped: 'hold', ghost: 'none', demoZones: NR_DEMO_ZONES,
    medal: DPT['DPN-10'],
    brief: '24時間レースと同じ、速さの違う60台が同じコースを走る。GT3 には抜かせ、遅い車は安全に抜き、Code 60 と黄旗を守って3周。試されるのは速さではなく、共存する力だ。' },
  // ---------------- 耐久レース模擬訓練（国内）（TEAM OVERTAKE 独自。つくば・GR86 レース仕様） ----------------
  // offWarn：コースアウト（4輪とも白線の外）は offWarn 回まで警告（超えると失格）。壁・接触は失格
  // kind 'endu'：コントロールラインから laps 周。燃料・タイヤの摩耗あり。pits：ピットイン（給油・タイヤ・ドライバー交代）ができる。
  // メダル：score 'avg'＝ピット・チームメイトの周を除いた平均ラップ、'total'＝合計タイム
  { id: 'E-01', stage: 'E', name: '連続10周走行', kind: 'endu', car: 'race', laps: 10, fuel: 50, sdMax: 0.5, pass: '10周（平均ラップ）。ラップのばらつき（標準偏差）0.5秒以内・コースアウト・接触なし',
    start: { s: 1700, lat: 'line', v: 110 }, medal: ET['E-01'], ghost: 'ai',
    brief: '耐久では、一番速い1周より、同じ速さの10周に価値がある。毎周同じブレーキポイント、同じラインで。' },
  { id: 'E-02', stage: 'E', name: '連続20周走行', kind: 'endu', car: 'race', laps: 20, fuel: 8, pits: true, tireMin: 0.3, offWarn: 3, pass: '20周（平均ラップ）。燃料は20周分は積んでいない。ゴールでタイヤの残り30%以上。コースアウトは3回まで警告',
    start: { s: 1700, lat: 'line', v: 110 }, medal: ET['E-02'], ghost: 'ai', demoPlan: false, demoPit: [{ lap: 10, liters: 8 }],
    brief: '燃料は足りない。いつ、何リットル入れるか。タイヤも最後まで持たせる。速さは、管理の上に乗せるものだ。' },
  { id: 'E-03', stage: 'E', name: '連続30周走行', kind: 'endu', car: 'race', laps: 30, fuel: 12, pits: true, sdMax: 1.0, offWarn: 3, tireMin: 0.15, pass: '30周（平均ラップ）。ばらつき（標準偏差）1秒以内・接触なし・タイヤの残り15%以上。コースアウトは3回まで警告',
    start: { s: 1700, lat: 'line', v: 110 }, medal: ET['E-03'], ghost: 'ai', demoPlan: false, demoPit: [{ lap: 15, liters: 10 }],
    brief: '1分07秒を一度出すことより、30周維持することが大事だ。ピットの周はばらつきに数えない。' },
  { id: 'E-04', stage: 'E', name: '燃料残量僅少', kind: 'endu', car: 'race', laps: 8, fuel: EFUEL, noPit: true, pass: '給油せずに8周を走りきる（平均ラップ）',
    start: { s: 1700, lat: 'line', v: 110 }, medal: ET['E-04'], ghost: 'ai', demoPlan: false, demoVmax: 125,
    brief: 'ピットから「給油はできない」と言われた。全開では足りない。どこで燃料を残すかを考えて、最後まで走れ。' },
  { id: 'E-05', stage: 'E', name: '摩耗したタイヤでの走行', kind: 'endu', car: 'race', laps: 3, fuel: 30, noPit: true, tireLife0: 0.27, pass: '残り27%のタイヤのまま3周（平均ラップ）。コースアウトなし',
    start: { s: 1700, lat: 'line', v: 110 }, medal: ET['E-05'], ghost: 'ai', demoBoost: 0.93,
    brief: 'タイヤはもう残っていない。グリップは急に無くなる。ピットまでの3周、コースに留まることが仕事だ。' },
  { id: 'E-06', stage: 'E', name: '車両性能低下時の走行', kind: 'endu', car: 'race', laps: 5, fuel: 30, noPit: true, pass: '右前のサスペンションが傷んだ車で5周（平均ラップ）。損傷を 50% まで悪化させない',
    damage: { grip: [1, 0.85, 1, 1], g: 1.35, gRate: 0.006, kerbRate: 0.006, start: 0.3, max: 0.5 },
    start: { s: 1700, lat: 'line', v: 110 }, medal: ET['E-06'], ghost: 'ai', demoBoost: 0.92,
    brief: '右前を縁石にぶつけた。走れるが、横Gをかけすぎたり縁石に乗ったりすると壊れていく。車をゴールまで運べ。' },
  { id: 'E-07', stage: 'E', name: '降雨時のピット判断', kind: 'endu', car: 'race', laps: 6, fuel: 40, pits: true, score: 'total', weather: [{ at: 1.4, wet: true }], wetBy: 1.6,
    pass: '6周の合計タイム。途中で雨が降る。降り始めてから 1.6周以内にウェットタイヤへ交換する',
    start: { s: 1700, lat: 'line', v: 110 }, medal: ET['E-07'], ghost: 'ai', demoPit: [{ lap: 2, compound: 'wet' }],
    brief: '雨雲が近い。スリックで濡れた路面は走れない。ピットに入るのが早すぎても遅すぎても負ける。判断するのはお前だ。' },
  { id: 'E-08', stage: 'E', name: 'ドライバー交代', kind: 'endu', car: 'race', laps: 4, fuel: 20, pits: true, score: 'total', order: { lap: 2, liters: 10, compound: 'medium', change: 1 },
    radio: [{ lap: 2, type: 'order', text: 'この周でピットイン。給油 10L・タイヤ交換（ミディアム）・ドライバー交代（セカンドドライバーのゼロが1周）' }],
    pass: '4周の合計タイム。2周目の終わりにピットインし、指示どおりの作業（給油 10L・ミディアムに交換・交代してセカンドドライバーのゼロが1周）',
    start: { s: 1700, lat: 'line', v: 110 }, medal: ET['E-08'], ghost: 'ai', demoPit: [{ lap: 2, liters: 10, compound: 'medium', change: 1 }],
    brief: '交代はチームの仕事だ。指示された作業を、ひとつも間違えずに。セカンドドライバーのゼロの1周のあと、もう一度お前が乗る。' },
  { id: 'E-09', stage: 'E', name: '無線指示への対応', kind: 'endu', car: 'race', laps: 7, fuel: 40, pits: true, score: 'total',
    radio: ERADIO, demoPit: [{ lap: 4 }], demoSaveV: 130,
    pass: '7周の合計タイム。無線の指示（プッシュ・燃料セーブ・ピットイン・ペース一定）をすべて守る',
    start: { s: 1700, lat: 'line', v: 110 }, medal: ET['E-09'], ghost: 'ai', demoPlan: false,
    brief: 'ピットからの無線は、レース全体を見ている者の声だ。自分の考えより先に、まず指示を守れ。' },
  { id: 'E-10', stage: 'E', name: '国内耐久レース（最終試験）', kind: 'race', layout: 'fuji_gp', car: 'race', endurance: 24, field: 12, grid: 8, minStops: 1, final: true,
    pass: '24分耐久（12台・8番グリッド）でクラス3位以内。ピットストップ1回以上（必須）・ペナルティなし',
    medal: { type: 'pos', gold: 1, silver: 2, bronze: 3 },
    brief: '富士の24分耐久。全員がどこかで1回ピットに入る。コースの上だけでなく、ピットでも順位は動く。' },
  // ---------------- NLS 参戦（ニュルの耐久シリーズ。24時間耐久コース・GR86 レース仕様・SP3 クラス） ----------------
  // kind 'nls'：ローリングスタートから4周（実際の4時間レースを短くしたもの）。60台（GT3 14・自分のクラス SP3 26・遅いクラス V3 20）。
  // ピットイン1回以上（給油）とドライバー交代（セカンドドライバーのゼロの周は簡易計算で早送り）が必須。順位は自分のクラスの中で数える
  // 「順位が悪くても、走行実績と安全基準を満たせば 24h の資格」：NLS-01 は完走すれば合格（メダルはクラス順位）
  NLS_RACE('NLS-01', 'NLS 第1戦（4時間レース・晴れ）', { silver: 15, bronze: 26 },
    'ローリングスタートから4周（4時間レースを短縮）。完走・重大事故なし・重大違反なし・ピット作業とドライバー交代を正しく終える（順位は問わない）',
    '最初の NLS。勝つ必要はない。60台の中で4時間ぶんを走りきり、ピットで車をセカンドドライバーのゼロに渡して、戻ってくること。それが実績になる。'),
  NLS_RACE('NLS-02', 'NLS 第2戦（4時間レース・天候変動）', { silver: 11, bronze: 13, demoSkill: 0.96 /* B15（車の個性とパーツの効き方）のあと：0.96 で10位、0.965 は14位、0.955 は接触。その前（ブレーキの坂・横の割合を直したあと）：0.96 で12位、0.965 は14位、0.955 は17位、0.94・0.95 は18〜20位（展開が少しの差で大きく変わる） */, weather: [{ at: 0.55, wet: true }, { at: 1.75, wet: false }], demoPit: [{ lap: 1, compound: 'wet' }, { lap: 2, liters: 16, change: 1, compound: 'medium' }] },
    'ローリングスタートから4周。途中で雨が降ってやむ。クラス上位50%（13位以内）・重大事故なし・重大違反なし・ピット作業とドライバー交代を正しく終える',
    'アイフェルの天気は読めない。1周目の途中で雨が来る。タイヤを替えに入るか、スリックで耐えるか。決めるのは君だ。'),
  // ---------------- ニュル24h 出場（STEP8・最終目標。24時間耐久コース・GR86 レース仕様・SP3 クラス） ----------------
  { id: '24H-01', stage: '24H', name: '予選（Top-Qualifying）', kind: 'laps', layout: NR, car: 'race', laps: 1,
    pass: '24時間耐久コースを単独で1周アタック（重大なコースアウトは無効）。タイムで決勝のクラスのグリッドが決まる（ゴールドでクラスのポールポジション）',
    start: { s: NLS_L - 600, lat: 'line', v: 150 }, medal: DT(H24Q), ghost: 'ai', demoZones: NR_DEMO_ZONES,
    brief: 'いよいよ本番だ。予選のタイムが、そのまま決勝のグリッドになる。前から出られれば、夜までにクラスの先頭集団にいられる。' },
  {
    ...NLS_RACE('24H-02', 'ニュル24時間 決勝', { silver: 2, bronze: 3 }, '', ''),
    stage: '24H', laps: 10, fuel: 25, minStops: 2, changeMin: 2, warnMax: 8, afterAll: true, final: true, clock: H24,
    demoSkill: 0.97, // 足回りの計算の振動を直したあと：0.965 はクラス6位、0.955・0.96 は壁に当たった、0.97・0.975 で1位（以前：ライバルがタイヤの減りで遅くなるようにしたあと 0.97 では壁に当たり 0.965 に）
    short: '10周（24時間を短縮）：クラス3位以内・ドライバー交代2回以上・重大事故/違反なし（警告8回まで）',
    pass: 'ローリングスタートから10周（24時間を短縮。1周＝2.4時間）。夜と雨を越えてクラス3位以内（表彰台）。ドライバー交代2回以上（セカンドドライバーのゼロの周は早送り）・重大事故なし・重大違反なし',
    brief: '15時30分、スタート。夜が来て、雨が来て、また朝が来る。ゴールしたとき、表彰台に立っていること。TEAM OVERTAKE が、ここまで来た理由だ。',
    grid: { ...NLS_RACE('x', '', {}, '', '').grid, n: H24.classN, me: 8, pitEvery: 4 },
    gridFrom: '24H-01', // 決勝のグリッド：予選の自己ベストから（h24Grid）。予選の記録がなければ me
    weather: [{ at: 4.35, wet: true }, { at: 6.15, wet: false }],
    demoPit: [{ lap: 2, liters: 24, change: 2, compound: 'medium' }, { lap: 5, liters: 20, compound: 'wet' }, { lap: 7, liters: 12, change: 2, compound: 'medium' }],
    medal: { type: 'pos', gold: 1, silver: 2, bronze: 3 },
  },
];
// ブロンズ（＝合格の基準）は B15 の前より厳しくしない：時間で決める試験のブロンズは max（測り直した値, B15 の前の値）。
// B15 のあとのお手本の記録でゴールド・シルバーは動いたが、以前に合格できた走りは今も合格できるように（以下は B15 の前のブロンズのほうが緩い試験）
export const PRE_B15_BRONZE = { 'A-06': 62, 'IC-01': 36.02, 'IC-03': 17.51, 'IC-05': 165.8, 'IC-06': 208.85, 'IC-07': 200.04, 'IC-08': 185.26, 'IC-10': 171.65, 'N-03': 23.5, 'N-04': 28.8, 'N-08': 28.6, 'N-09': 23.4, 'N-11': 497.3, 'DPN-04': 328.4, 'DPN-05': 54.2, 'DPN-06': 538.1, 'DPN-07': 565, 'DPN-08': 237.8, 'DPN-09': 175.5, 'DPN-10': 745.2, 'E-01': 69.03, 'E-02': 72.07, 'E-03': 72.08, 'E-04': 75.58, 'E-05': 71.95, 'E-06': 71.76, 'E-07': 464.99, 'E-08': 377.91, '24H-01': 673.2 };
// 物理の版 3（B15 の続き：純正タイヤの見直し・荷重感度・車ごとの足回りの形）の測り直しの前のブロンズ（上の PRE_B15_BRONZE を当てたあとの値）。これより厳しくもしない
export const PRE_PV3_BRONZE = { 'B-03': 14.5, 'B-04': 22.5, 'B-05': 30.27, 'B-06': 33.14, 'A-02': 11.6, 'A-03': 8.05, 'A-04': 14.1, 'A-06': 62, 'A-07': 86.18, 'A-08': 224.8, 'A-09': 89.24, 'A-10': 89.65, 'IC-01': 36.02, 'IC-02': 33.77, 'IC-03': 17.51, 'IC-04': 370.2, 'IC-05': 165.8, 'IC-06': 208.85, 'IC-07': 200.04, 'IC-08': 185.26, 'IC-10': 171.65, 'IC-11': 33.64, 'N-01': 37.4, 'N-02': 32.9, 'N-03': 23.5, 'N-04': 28.8, 'N-05': 21.7, 'N-06': 31, 'N-07': 21.8, 'N-08': 28.6, 'N-09': 23.4, 'N-10': 56.9, 'N-11': 497.3, 'DPN-02': 94.1, 'DPN-03': 62.3, 'DPN-04': 328.4, 'DPN-05': 54.2, 'DPN-06': 538.1, 'DPN-07': 565, 'DPN-08': 237.8, 'DPN-09': 175.5, 'DPN-10': 745.2, 'E-01': 69.03, 'E-02': 72.07, 'E-03': 72.08, 'E-04': 75.58, 'E-05': 71.95, 'E-06': 71.76, 'E-07': 464.99, 'E-08': 377.91, 'E-09': 531.41, '24H-01': 673.2 };
const BRONZE_KEEP_SKIP = ['DPN-04']; // 測り直した基準をそのまま使う試験（上の DPN-04 の説明）
for (const t of TESTS) if (t.medal.type === 'time' && !BRONZE_KEEP_SKIP.includes(t.id)) { const b = Math.max(PRE_B15_BRONZE[t.id] ?? 0, PRE_PV3_BRONZE[t.id] ?? 0); if (b > t.medal.bronze) t.medal = { ...t.medal, bronze: b }; }
export const TEST_BY_ID = Object.fromEntries(TESTS.map((t) => [t.id, t]));
export const stageTests = (stage) => TESTS.filter((t) => t.stage === stage);

export const MEDALS = ['gold', 'silver', 'bronze'];
export const MEDAL_NAME = { gold: 'GOLD', silver: 'SILVER', bronze: 'BRONZE' };
export const MEDAL_COLOR = { gold: '#ffcf3a', silver: '#d6dbe4', bronze: '#d08b52' };
const MEDAL_RANK = { gold: 3, silver: 2, bronze: 1 };

// 値が大きいほど良い（点数・タイヤの残り）
export const higherBetter = (test) => test.medal.type === 'score' || test.medal.type === 'tire';
// 結果の値からメダル（null = 不合格）
export function medalOf(test, value) {
  const m = test.medal;
  if (value == null || !Number.isFinite(value)) return null;
  const better = higherBetter(test) ? (a, b) => a >= b : (a, b) => a <= b;
  for (const k of MEDALS) if (better(value, m[k])) return k;
  return null;
}
export function fmtMedalValue(test, v) {
  if (v == null || !Number.isFinite(v)) return '--';
  const m = test.medal;
  if (m.type === 'err') return `${v.toFixed(2)}m`;
  if (m.type === 'pos') return `${v}位`;
  if (m.type === 'tire') return `タイヤ残り ${(v * 100).toFixed(1)}%`;
  if (m.type === 'score') return test.kind === 'quiz' ? `${v}問正解` : `${v.toFixed(1)}点`;
  if (v >= 60) { const mm = Math.floor(v / 60); return `${mm}:${(v - mm * 60).toFixed(3).padStart(6, '0')}`; }
  return `${v.toFixed(3)}秒`;
}

// 自己ベストが旧ルール（B15 の前の物理）の記録か。筆記（quiz）は物理と関係ないので分けない
export const bestOld = (test, r) => r?.best != null && test.kind !== 'quiz' && oldRule(r);
// 自己ベストの表示（旧ルールの記録には印）
export const fmtBest = (test, r) => `${fmtMedalValue(test, r.best)}${bestOld(test, r) ? '（旧ルール）' : ''}`;

// ---------------- 記録（story.licenses） ----------------
export function licState(st) {
  const L = (st.licenses ||= {});
  L.tests ||= {}; L.granted ||= {}; L.stats ||= { attempts: 0, incidents: 0 };
  return L;
}
export const testRec = (st, id) => licState(st).tests[id] || null;
export const hasLicense = (st, stage) => !!licState(st).granted[stage];
export function stageOpen(st, stage) {
  const S = STAGES.find((x) => x.id === stage);
  return !!S && S.ready && (!S.need || hasLicense(st, S.need));
}
// 最終試験の受験資格（afterAll：同じ段階のほかの試験すべてに合格してから）
// tier：その段階の途中の資格（Permit C・B）を取ってから
export function testLocked(st, test) {
  if (test.tier && !licState(st).granted[`${test.stage}-${test.tier}`]) return `Permit ${test.tier} を取得すると受験できます`;
  if (test.afterAll && !stageTests(test.stage).every((x) => x === test || testPassed(st, x.id))) return `${STAGES.find((x) => x.id === test.stage).name}のほかの試験すべてに合格すると受験できます`;
  return false;
}
// 取得したもの（段階の id、または段階の途中の資格 'DPN-C' など）の名前と解放の説明
export function grantInfo(id) {
  const S = STAGES.find((x) => x.id === id);
  if (S) return { name: S.tiers ? `${S.name}（${'Permit A'}）` : S.name, unlock: S.unlock };
  const [sid, tid] = id.split('-'), P = STAGES.find((x) => x.id === sid), T2 = P?.tiers?.find((x) => x.id === tid);
  return { name: `${P?.name || sid}（${T2?.name || tid}）`, unlock: T2?.unlock };
}
export function testPassed(st, id) { const r = testRec(st, id); return !!(r && (r.medal || r.exempt)); }

// 試験の結果を記録する。res = { value, pass, incident, detail }。戻り値：{ medal, improved, granted（新たに取得した段階）, title }
export function recordResult(st, test, res) {
  const L = licState(st);
  if (!st._ch) { L.stats.attempts++; if (res.incident) L.stats.incidents++; } // タイトルからの挑戦（B1）は本編の挑戦回数に数えない
  const r = (L.tests[test.id] ||= { tries: 0, passes: 0 });
  r.tries++;
  let medal = res.pass ? medalOf(test, res.value) : null;
  // チェックポイントから再開した走り（A11）：メダルはシルバーまで。記録はシルバーの基準の値に
  const capped = medal && res.medalCap && MEDAL_RANK[medal] > MEDAL_RANK[res.medalCap];
  if (capped) { medal = res.medalCap; res = { ...res, value: test.medal[res.medalCap] }; }
  let improved = false;
  if (medal) {
    r.passes++;
    if (test.medal.type === 'tire' && r.best > 1) r.best = null; // IC-09 は以前タイムでメダルを決めていた（記録のタイムは比べられないので捨てる）
    // 旧ルール（B15 の前の物理）の自己ベストは、今のルールで合格した記録に置き換える（前の値は oldBest に残す。メダルはそのまま）
    const old = bestOld(test, r);
    const better = r.best == null || old || (higherBetter(test) ? res.value > r.best : res.value < r.best);
    if (old) r.oldBest = r.best;
    if (better) { r.best = res.value; r.pv = PHYS_VER; r.detail = res.detail || null; r.date = new Date().toISOString(); improved = true; }
    if (!r.medal || MEDAL_RANK[medal] > MEDAL_RANK[r.medal]) { r.medal = medal; improved = true; }
    r.exempt = false;
  }
  if (res.stats) r.stats = res.stats; // 安定性などの評価に使う値（最後に合格した走り）
  const granted = checkGrant(st);
  const title = checkTitle(st);
  return { medal, improved, granted, title };
}

// 段階の全試験に合格していればライセンスを授与（戻り値：新たに取得した段階の id の配列）
export function checkGrant(st) {
  const L = licState(st), out = [];
  for (const S of STAGES) {
    if (!S.ready || L.granted[S.id] || !stageOpen(st, S.id)) continue;
    const tests = stageTests(S.id);
    for (const T2 of S.tiers || []) { const k = `${S.id}-${T2.id}`; if (!L.granted[k] && tests.slice(0, T2.n).every((t) => testPassed(st, t.id))) { L.granted[k] = new Date().toISOString(); out.push(k); } }
    const races = S.races ? (L.raceFinishes || 0) >= S.races : true; // 段階R：国内A取得後のサーキットレース完走数
    if (races && stageTests(S.id).every((t) => testPassed(st, t.id))) { L.granted[S.id] = new Date().toISOString(); out.push(S.id); }
  }
  return out;
}
// 段階R（国内公認レース参戦）：国内A取得後に、サーキットレース（ARCADE 以外）を完走した回数を数える。戻り値：新たに取得した段階
export function recordRaceFinish(st, { layout, pos }) {
  const L = licState(st);
  if (!pos || !hasLicense(st, 'A')) return [];
  L.raceFinishes = (L.raceFinishes || 0) + 1;
  (L.raceLog ||= []).push({ layout, pos, date: new Date().toISOString() });
  if (L.raceLog.length > 20) L.raceLog.shift();
  return checkGrant(st);
}
// 全61試験ゴールドで隠し称号
export function checkTitle(st) {
  const L = licState(st);
  if (L.title) return false;
  const golds = Object.values(L.tests).filter((r) => r.medal === 'gold').length;
  if (golds >= TOTAL_TESTS) { L.title = new Date().toISOString(); return true; }
  return false;
}

// 免除：通常のサーキット走行（走行会・レース）でノーマル GR86 の記録が基準を満たしていれば合格扱い（ブロンズ相当・メダルなし）
export function checkExempt(st, stockPwr) {
  const L = licState(st), out = [];
  for (const t of TESTS) {
    if (t.exemptBy !== 'circuitLap' || testPassed(st, t.id) || !stageOpen(st, t.stage)) continue;
    const lap = st.circuitLaps?.[LICENSE_LAYOUT];
    if (lap && lap.carId === LICENSE_CAR && (lap.pwr == null || lap.pwr >= stockPwr - 0.05) && lap.time <= t.medal.bronze) {
      (L.tests[t.id] ||= { tries: 0, passes: 0 }).exempt = true; out.push(t.id);
    }
  }
  if (out.length) checkGrant(st);
  return out;
}

// ---------------- ドライバー評価（5項目） ----------------
// スピード（ベストラップ・区間タイム）・バトル（追い越し）・安定性（ラップのばらつき・ライン）・管理能力（停止精度・ピット）・安全性（接触・コースアウト・違反）
export const SKILLS = [['speed', 'スピード'], ['battle', 'バトル'], ['stable', '安定性'], ['manage', '管理能力'], ['safety', '安全性']];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function driverRatings(st) {
  const L = licState(st), R = (id) => L.tests[id], out = {};
  const avg = (xs) => { const v = xs.filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  const timeScore = (id, k = 400) => { const r = R(id), t = TEST_BY_ID[id]; return r?.best != null ? clamp(100 - (r.best / t.medal.gold - 1) * k, 0, 100) : null; };
  out.speed = avg(['B-05', 'A-02', 'A-03', 'A-04', 'A-09', 'A-10'].map((id) => timeScore(id)));
  out.battle = avg([timeScore('A-08', 150)]);
  const sd = R('A-10')?.stats?.sd;
  out.stable = avg([sd != null ? clamp(100 - sd * 40, 0, 100) : null, R('A-05')?.best ?? null]);
  const err = R('A-01')?.best;
  out.manage = avg([err != null ? clamp(100 - err * 15, 0, 100) : null, timeScore('A-06', 300), timeScore('B-03', 200)]);
  out.safety = L.stats.attempts >= 3 ? Math.round(clamp(100 - (L.stats.incidents / L.stats.attempts) * 80, 0, 100)) : null;
  return out;
}
// チームメイト（ゲーム内の想定値。試験の結果ではなく、ストーリー上のそれぞれの持ち味）。
// 第五部のスケジュールの行動で伸びる（st.teamGrow：全員に同じだけ足す。100 まで。schedule.js の TEAM_GROW）
export const TEAM_RATINGS = [
  { name: 'ゼロ', note: 'ストリート最速。レースの管理は苦手', v: { speed: 97, battle: 82, stable: 74, manage: 50, safety: 66 } },
  { name: 'ノア', note: '安定して速い。夜間・長いスティント向き', v: { speed: 88, battle: 72, stable: 92, manage: 84, safety: 90 } },
  { name: 'カナタ', note: '峠仕込みのバトル。熱くなりやすい', v: { speed: 93, battle: 94, stable: 68, manage: 55, safety: 62 } },
  { name: '辻本アキラ', note: '機械に強い。トラブル時の判断役', v: { speed: 80, battle: 70, stable: 86, manage: 95, safety: 88 } },
];

// 伸びを足したチームメイトの評価
export function teamRatings(st) {
  const g = st?.teamGrow || {};
  return TEAM_RATINGS.map((m) => ({ ...m, base: m.v, v: Object.fromEntries(SKILLS.map(([k]) => [k, Math.min(100, m.v[k] + (g[k] || 0))])) }));
}

// ---------------- 筆記試験 ----------------
// [問題, 正解, 解説（1行）, 不正解…]。内容は JAF 国内競技規則・FIA 国際モータースポーツ競技規則（付則 H・L）に沿って、ゲーム用にやさしく言い換えたもの
export const QUIZ_RULES = [
  ['ピットロードの制限速度を超えて走ると？', 'ペナルティ（ドライブスルーなど）の対象になる', 'ピットロードには作業中のメカニックがいるため速度が制限され、違反には罰則が科される', '速度が出ていなければ問題ない', 'ピットの作業時間が短くなる', 'タイヤが温まるので推奨される'],
  ['黄旗が出ている区間での追い越しは？', '黄旗区間を抜けるまで禁止', '黄旗は前方の危険を示し、その区間（緑旗の地点まで）では追い越しが禁止される', '相手が遅ければ許される', '直線なら許される', 'ブレーキング中なら許される'],
  ['グリッドでエンジンが止まってしまったら？', '腕を上げてオフィシャルとほかのドライバーに知らせる', 'スタートできない車は腕を上げて合図し、後ろの車とオフィシャルに危険を知らせる決まり', 'すぐに車を降りる', '後ろの車に押してもらう', '何もせずスタートを待つ'],
  ['コースアウトしてコースに戻るときは？', '安全を確かめ、ほかの車の進路を妨げずに戻る', 'コースへの復帰は安全なときだけ。戻ることで有利になったり他車を危険にさらしたりしてはいけない', '最短距離で急いで戻る', 'コースを横切って反対側から戻る', 'ハザードを出せばいつでも戻ってよい'],
  ['順位を守るための進路変更（ブロック）は？', '同じ直線で1回まで。相手の真横に並んだら幅を残す', 'ポジションを守るための進路変更は1回まで。レコードラインへ戻るときは少なくとも車1台分の幅を残す', '何回でもよい', 'ブレーキング中に何回でもよい', '相手が並んだら幅寄せしてよい'],
  ['走行中に車が止まってしまったら？', 'できるだけコース外の安全な場所に止め、マーシャルの指示に従う', '止まった車はほかの車の危険になる。できるだけ走路から離して止め、マーシャルの指示を待つ', 'その場で修理する', 'コースの真ん中に止めて助けを待つ', '逆走してピットへ戻る'],
  ['赤旗で競技が中断されたら？', '直ちに減速し、追い越しをせずにピット（指示された場所）へ向かう', '赤旗は競技の中断。全車がいつでも止まれる速度に落とし、追い越さずに指示された場所へ戻る', 'そのままの速さでピットへ急ぐ', '止まった場所でエンジンを切って待つ', '順位を確定させるため全開で1周する'],
  ['青旗が振られたら？', '後ろから速い車が来ている。進路を譲る', '青旗は速い車（決勝では周回遅れにしようとする車）が迫っている合図。早めに抜かせる', '前方に事故車がいる', '最終ラップの合図', 'ピットに入れという指示'],
  ['レースで必要な装備は？', 'ヘルメット・耐火性のレーシングスーツ・グローブ・シューズなど', '規則に合ったヘルメットと耐火性の装備（スーツ・下着・グローブ・シューズなど）が求められる', 'ヘルメットだけ', '運動靴と手袋', '普段着でよい'],
  ['車検（公式車両検査）とは？', '車両が規則に合っているか競技の前に検査すること', '競技の前（と後）に、車両と安全装備が規則に合っているかをオフィシャルが検査する', '公道の車検と同じもの', 'タイムを計測すること', 'ドライバーの健康診断'],
  ['フォーメーションラップでの追い越しは？', '原則禁止（出遅れた車が元の位置へ戻る場合などを除く）', 'フォーメーションラップは隊列の確認のための周回。出遅れた車が元の位置へ戻る場合などを除いて追い越せない', '自由に追い越してよい', 'タイヤを温めるためなら許される', 'ピットアウトした車だけ許される'],
  ['ジャンプスタート（フライング）とは？', 'スタート合図より前に車を動かすこと（ペナルティ）', 'スタートの合図より先に動き出すと、ドライブスルーなどのペナルティの対象になる', '縁石を使って跳ねること', 'ローリングスタートのこと', '予選で最初に走ること'],
  ['ピット出口の白線（ブレンドライン）は？', '越えたり踏んだりしてコースへ出てはいけない', 'ピット出口の線はコースへの合流を安全にするためのもの。越えるとペナルティの対象になる', '越えた方が速く合流できる', '雨の日だけ守ればよい', '後続がいなければ越えてよい'],
  ['周回遅れになりそうなときは？', '青旗に従い、急な進路変更をせずに速い車へラインを譲る', '譲る側は予測しやすく走るのが大事。急な進路変更や急ブレーキはかえって危ない', '急にブレーキを踏んで止まる', '追い越されないように守る', 'ピットへ入らなければならない'],
  ['チェッカーを受けたあとは？', '減速してクールダウンラップを走り、追い越しをせずにピットへ', 'チェッカーのあとは競技が終わっている。速度を落とし、オフィシャルの指示に従ってピット（車両保管場所）へ戻る', '全開でもう1周する', 'その場で止まって車を降りる', 'コースを逆走してピットへ戻る'],
  ['接触してほかの車をコース外へ押し出したら？', 'ペナルティの対象になりうる', '接触の原因を作った車には、審査委員会がペナルティを科すことがある', 'レースの一部なので何もない', '押し出された側にペナルティ', '抜いた側の順位が上がるだけ'],
  ['白旗の意味は？', '前方に低速の車両（作業車・救急車など）がいる', '白旗はその区間にとても遅い車（作業車・救急車・遅いレース車両）がいることを知らせる', '競技の終了', 'コースクリア', 'ピットへ入れ'],
  ['黄色と赤の縦縞の旗の意味は？', '路面が滑りやすい（オイル・砂・水など）', '黄赤縦縞旗は、その先の路面のグリップが落ちていることを知らせる', '最終ラップ', 'ペナルティ', 'スタートのやり直し'],
  ['緑旗の意味は？', '危険区間の終わり（コースクリア）', '緑旗は黄旗などの区間が終わったことを示す。ここから追い越しができる', '追い越し禁止', 'ピットロードの入口', 'レースの中断'],
  ['JAF の国内Bライセンス（国内競技運転者許可証B）で出られる競技は？', 'ジムカーナ・ダートトライアル・ラリーなど（レースは国内A以上）', 'JAF の国内Bはジムカーナ・ダートトライアル・ラリーなどのスピード競技のための資格。サーキットのレースに出るには国内A以上が必要', 'すべての国際レース', 'ニュル24時間レース', 'JAF 公認のレースすべて'],
  ['セーフティカー（SC）が出ている間の追い越しは？', '原則禁止（ピットへ入る車や、オフィシャルに合図された車などを除く）', 'SC の間は全車がSCの後ろに隊列を作り、決められた例外を除いて追い越せない', '直線なら自由', 'SC を抜いて先頭に出てよい', '周回遅れの車だけは何台抜いてもよい'],
  ['ローリングスタートで、追い越しができるようになるのは？', 'スタートの合図が出て、コントロールライン（スタートライン）を越えてから', 'ローリングスタートでは、合図が出たあともスタートラインを越えるまで追い越しは禁止', 'ペースカーがピットへ入った瞬間', '最終コーナーを立ち上がったとき', 'いつでもよい'],
  ['スタンディングスタートで、スタートの合図になるのは？', '赤いシグナルがすべて消えたとき', 'スタンディングスタートでは赤いシグナルが点いていき、全部消えた瞬間がスタート', '赤いシグナルが全部点いたとき', '緑旗が振られたとき', '前の車が動いたとき'],
  ['HANS などの FHR（頭部と頸部の保護装置）は何のため？', '衝突のときに頭が大きく振られて首を痛めるのを防ぐ', 'FHR はヘルメットとシートベルトで頭の動きを抑え、正面衝突での首のけがを防ぐ装置', 'ヘルメットを軽くするため', '視界を広くするため', '無線の音を聞きやすくするため'],
  ['「ドライブスルーペナルティ」とは？', 'ピットロードを制限速度で通り抜け、止まらずにコースへ戻る罰', 'ドライブスルーはピットロードを通るぶんの時間を失わせる罰。止まって作業することはできない', 'ピットで10秒止まる罰', '次のレースのグリッドを下げる罰', 'ピットで給油してよい罰'],
  ['「ストップ＆ゴー」ペナルティでピットに止まっている間の作業は？', 'できない（決められた時間止まってから、そのまま出る）', 'ストップ＆ゴーは指定の場所で決められた秒数止まる罰で、その間の給油やタイヤ交換はできない', 'タイヤ交換だけならできる', '給油だけならできる', '何をしてもよい'],
  ['コース上で車をバック（逆走）させてよいのは？', '原則禁止。危険な場所から車を動かすためにどうしても必要なときだけ', 'コース上でレースの向きと逆に走るのはとても危険なため禁止。例外は車を危険な位置から移すときだけ', 'スピンしたあとなら自由', 'コーナーを行き過ぎたときは戻ってよい', 'ピットが近いときは逆走で戻ってよい'],
  ['ドライバーズブリーフィング（ドライバーの説明会）は？', '出席は義務。欠席すると罰則の対象になる', 'ブリーフィングではそのレースの決まりや注意が説明される。出席しないと罰金などの対象になる', '出たい人だけ出ればよい', 'チームの代表が出ればドライバーは不要', '予選の上位だけが出る'],
  ['パルクフェルメ（車両保管）とは？', '決められた間、車を保管し、許可なく作業や持ち出しができない区域', 'レース後の再車検などのため、車は決められた時間パルクフェルメに置かれ、勝手に触れない', 'ピットの作業場所', '観客の駐車場', 'スタート前に並ぶグリッドのこと'],
  ['走路外走行（トラックリミット違反）になるのは？', '車の4輪すべてが、コースの縁の白線の外に出たとき', '白線はコースの一部。4輪とも白線の外に出ると、走路を外れたとみなされる', 'タイヤが1本でも白線に触れたとき', '縁石に乗ったとき', 'コースの中央線を越えたとき'],
  ['競技の結果や他車の行為に異議があるときは？', '決められた時間内に、書面に抗議料を添えて提出する（抗議）', '抗議は規則に定められた手続き。口頭やコース上での抗議は認められない', 'コース上で相手の車に幅寄せする', '相手のピットへ直接文句を言いに行く', 'SNS に書き込めば審議される'],
  ['ポールポジションとは？', '予選1位の車が並ぶ、グリッドのいちばん前の位置', 'ポールポジションは予選の最速の車が得るスタート位置。グリッドの最前列の先頭', 'ピットロードの出口', '決勝の最終ラップ', '観客席の最前列'],
];

// 旗：[名前, 描き方, 意味, 解説]（FIA 付則 H・JAF の旗信号）
export const FLAGS = [
  ['緑旗', 'green', 'コースクリア（危険区間の終わり）', '黄旗区間などの終わりを示し、ここから追い越しができる。走行の開始にも使われる'],
  ['黄旗（1本・振動）', 'yellow', '前方に危険。減速し、追い越し禁止', '走路の近くに危険がある。速度を落とし、緑旗の地点まで追い越さない'],
  ['黄旗（2本・振動）', 'yellow2', '大きな危険。大幅に減速して止まれるように。追い越し禁止', '走路が一部または全部ふさがれていることもある。いつでも止まれる速度まで落とす'],
  ['赤旗', 'red', '競技の中断。減速し、追い越しをせずにピットへ', '事故や天候で競技を続けられないときに全ポストで出る。止まれる速度で指示された場所へ'],
  ['青旗', 'blue', '後ろから速い車が来ている。進路を譲る', '決勝では周回遅れにしようとする車が迫っている合図。早めに抜かせる'],
  ['白旗', 'white', '前方に低速の車両（作業車・救急車など）', 'その区間にとても遅い車がいる。急に追いつくことに備える'],
  ['黒旗（ゼッケン表示）', 'black', '表示された車はピットへ（失格・ペナルティ）', 'ゼッケンの車は次の周にピットへ入り、オフィシャルの指示を受ける'],
  ['オレンジボール旗', 'meatball', '車両に不具合。表示された車はピットへ', '黒地にオレンジの円。部品が落ちそう・煙など、表示された車は次の周にピットで直す'],
  ['黄赤縦縞旗', 'oil', '路面が滑りやすい（オイル・砂・水など）', 'その先の路面のグリップが落ちている。追い越し禁止ではないが、ラインとブレーキに注意'],
  ['黒白斜め旗', 'bw', '非スポーツマン的行為への警告', 'ゼッケンと一緒に1回だけ示される警告。繰り返せば黒旗になりうる'],
  ['チェッカーフラッグ', 'checker', '競技（走行）の終了', 'この旗を受けた周で走行は終わり。減速してピットへ戻る'],
];

// フラッグの理解（B-02）で、旗の絵の問題と混ぜて出す文章の問題
export const QUIZ_FLAGS = [
  ['黄旗区間の追い越し禁止が解けるのは？', '緑旗が出ている地点を過ぎてから', '黄旗区間の終わりは緑旗で示される。それまでは追い越せない', '事故車の横を過ぎた瞬間', '次の直線に入ったとき', '前の車が遅いとき'],
  ['黄旗1本と2本の違いは？', '2本はより大きな危険。いつでも止まれる速度まで落とす', '2本の黄旗は走路がふさがれていることもある大きな危険。止まる準備をする', '2本の方が危険が小さい', '2本なら追い越しが許される', '違いはない'],
  ['練習走行中に青旗が振られた。どうする？', '後ろから速い車が来ている。安全に抜かせる', '練習走行でも青旗は「速い車が迫っている」合図。ラインを譲る', 'ピットへ入る', 'セッションの終了', '前方に事故がある'],
  ['決勝で青旗が振られたのは、どういうとき？', '周回遅れにされようとしているとき', '決勝の青旗は、後ろの速い車があなたを周回遅れにしようとしている合図', '最終ラップになったとき', '自分がトップに立ったとき', '燃料が少ないとき'],
  ['ゼッケンと一緒に黒旗を示された。どうする？', '次の周にピットへ入り、オフィシャルの指示を受ける', '黒旗はその車への出頭の指示。ペナルティや失格の通知のこともある', 'あと3周は走ってよい', '最終ラップまで走ってよい', 'その場で止まる'],
  ['ゼッケンと一緒にオレンジボール旗を示された。意味は？', '車に不具合がある。次の周にピットへ入って直す', '自分では気付かない部品の脱落・液漏れ・煙などで、ほかの車に危険があるときに示される', '速く走れという指示', '最終ラップの合図', 'ピットロードが閉鎖された'],
  ['ゼッケンと一緒に黒白斜め旗を示された。意味は？', '危険な走りや非スポーツマン的行為への警告', '黒白斜め旗は1回だけの警告。同じことを繰り返せば重い罰になりうる', 'すぐに失格', 'ピットへ入れという指示', '最速ラップの記録'],
  ['黄赤縦縞旗が出ている区間での追い越しは？', '禁止ではないが、路面が滑りやすいので慎重に', '黄赤縦縞旗は路面の状態の知らせ。追い越し禁止は黄旗のときの決まり', '全面禁止', 'ピットロードでだけできる', '1台までなら許される'],
  ['白旗が出ている区間の先にいるのは？', '作業車・救急車・とても遅い車', '白旗はとても遅い車が走路にいる知らせ。急に追いつくことに備える', '先頭の車', '最終ラップの車', 'セーフティカーだけ'],
  ['国際（FIA）・JAF の規則で、白旗の意味として正しいのは？', '低速車両がいる（最終ラップの意味ではない）', '白旗を最終ラップの合図に使うのはアメリカのレースなど。FIA と JAF では低速車両の知らせ', '最終ラップ', '競技の中断', 'コースクリア'],
  ['赤旗が出たときに守ることは？', '減速し、追い越さずに指示された場所（ピットなど）へ向かう', '赤旗のときはコース上に事故車やオフィシャルがいることがある。いつでも止まれる速度で走る', '全開でピットへ急ぐ', 'その場でエンジンを切る', '順位を守るため後ろの車をブロックする'],
  ['緑旗が使われる場面として正しいのは？', '危険区間の終わりや、走行セッション・フォーメーションラップの開始', '緑旗は「ここから通常の走行」を示す。黄旗区間の終わりにも、走行の始まりにも出る', '競技の中断', '最終ラップ', 'ピットへ入れ'],
  ['チェッカーフラッグを受けたあとは？', '減速してクールダウンし、追い越しをせずにピットへ戻る', 'チェッカーで競技は終わり。その後の順位は変わらないので、安全に戻ることが大事', 'もう1周全開で走る', 'その場で止まる', '逆走してピットへ戻る'],
  ['全ポストで黄旗が振られ「SC」のボードが出た。どうする？', 'セーフティカーが出た。追い越さず、隊列に加わる', 'SC ボードと黄旗はセーフティカーの導入。追いついたら隊列の後ろに付く', '全開でSCに追いつき、抜いて先頭に出る', 'すぐにピットへ入らなければならない', '黄旗の区間だけ減速すればよい'],
  ['FCY（フルコースイエロー）が出たら？', 'コース全体で追い越し禁止。決められた速度（80km/h など）以下で走る', 'FCY はセーフティカーを出さずに、全車の速度を制限して作業を安全にする仕組み', '黄旗のポストの前だけ減速する', '速度はそのままでよい', 'すぐにエンジンを止める'],
  ['ピット出口の信号が赤のときは？', 'コースへ出てはいけない', 'ピット出口の赤信号はコースへの合流を止める合図。無視するとペナルティ', '左右を確かめれば出てよい', 'ゆっくりなら出てよい', 'クラクションを鳴らせば出てよい'],
  ['コースの旗を出しているのは？', 'コース沿いのポストにいるマーシャル（オフィシャル）', '旗はポストのマーシャルがドライバーへ伝える合図。見落とさないよう前の方を見ておく', 'チームのメカニック', '観客', 'ほかのドライバー'],
  ['黒旗と黒白斜め旗の違いは？', '黒旗はピットへの出頭の指示、黒白斜め旗は警告', '黒白斜め旗は「次はない」という警告。黒旗はピットへ戻れという指示', '同じ意味', '黒白斜め旗の方が重い', '黒旗は警告、黒白斜め旗は失格'],
  ['黄旗区間で前の車を抜いてしまったことに気付いた。どうする？', 'すぐに抜いた車へ順位を返す（それでも罰の対象になりうる）', '黄旗区間の追い越しは違反。順位を返せば審査で考慮されることがある', 'そのまま逃げ切る', '次の黄旗区間で抜かせればよい', 'ピットへ入れば帳消しになる'],
  ['黒旗と一緒に示されるボードに書かれているのは？', 'その旗を受ける車のゼッケン番号', '黒旗・オレンジボール旗・黒白斜め旗は、ゼッケンを示して特定の車だけに出す', '残りの周回数', '自分の順位', 'ラップタイム'],
  ['黄旗が出ている区間で守ることは？', '速度を落とし、進路を変える準備をして、追い越さない', '黄旗は前方の危険を示す。減速と追い越し禁止の2つを守る', '速度はそのまま、追い越しも自由', '追い越しはよいが減速する', 'その場で止まる'],
];

// ニュル（DMSB Permit Nordschleife）の筆記：NLS・24時間レースの規則（Code 60 など）とコースの知識を、ゲーム用にやさしく言い換えたもの
export const QUIZ_NRING = [
  ['「Code 60」の旗（紫の地に白い「60」）が出た区間では？', '60km/h 以下で走り、追い越し禁止', 'Code 60 はニュルで生まれた仕組み（今はほかのサーキットの耐久レースでも使われる）。SC を出さずに、その区間だけ速度を 60km/h に抑える', '60km/h まで減速すれば追い越してよい', '60秒以内にピットへ入る', '前の車と 60m 以上離れる'],
  ['Code 60 の区間が終わるのは？', '緑旗が出た地点', 'Code 60 の区間の終わりは緑旗で示される。そこまでは 60km/h と追い越し禁止を守る', '前の車が加速したとき', '60秒走ったとき', '次のコーナーの出口'],
  ['Code 60 の区間で、前の車との間が大きく開いた。どうする？', '60km/h 以下を守ったまま走る（追いつくための加速はしない）', '区間の中で 60km/h を超えると、理由に関係なく違反になる', '区間の中で追いつくまで加速する', '止まって後ろの車を待つ', '路肩に寄ってハザードを出す'],
  ['北コースで黄旗が2本振られている。どうする？', '大きく減速し、いつでも止まれる速度で。追い越し禁止', 'ニュルでも旗の意味は FIA と同じ。2本の黄旗は走路がふさがれていることもある', '1本のときと同じでよい', '追い越しは禁止だが速度はそのままでよい', 'すぐに赤旗と同じくピットへ戻る'],
  ['後ろから上位クラス（GT3 など）が近づいてきた。下位クラスの車がすべきことは？', '急な進路変更をせず、予想しやすいラインのまま抜かせる', '速さの違う車が100台以上走るので、抜かれる側が予測しやすく走るのがいちばん安全', 'すぐに急ブレーキをかけて道を空ける', '抜かれないように守る', 'コーナーの中で急に外へ避ける'],
  ['下位クラスの車を抜くときに気をつけることは？', '相手に分かる場所で余裕を持って抜く。見えないコーナーの中で無理に並ばない', '抜く側にも責任がある。相手のミラーに映る時間を作り、無理のない場所で抜く', '相手は譲るはずなのでどこでも並んでよい', 'パッシングを続けて道を空けさせる', 'クラクションで知らせればどこでも抜いてよい'],
  ['ニュルの北コース（ノルトシュライフェ）の1周の長さは？', '約20.8km', '北コースは約20.8km。GP コース（約5.1km）とつなぐと24時間レースのコース（約25km）になる', '約5.1km', '約13km', '約42km'],
  ['24時間耐久コースのレイアウトは？', 'GP コースと北コースをつないだ約25km', '24時間レースと NLS は GP コースと北コースを組み合わせて使う', '北コースだけを2周', 'GP コースだけ', '北コースの半分'],
  ['北コースが「難しい」と言われる理由として正しいのは？', '起伏・ジャンプ・見えないコーナーが多く、場所によって路面の状態も違う', '高低差は約300m。森の中を通り、場所によって天気も路面も変わる', 'コースが平らで目印がない', 'ピットが北コースの中にいくつもある', '一方通行ではない'],
  ['夜間の北コースで大切なことは？', 'コースの記憶と、前の車のライト・反射板で先を読む。見えない分だけ余裕を持つ', '北コースは照明がほとんどない。コースを覚えていることが前提になる', 'ヘッドライトを消して前の車に付いていく', '昼と同じ場所でブレーキを踏めばよい', '見通しが悪いので追い越しは常に禁止'],
  ['コースの一部だけ雨が降っている。どう走る？', '濡れた区間の手前で速度を落とし、区間ごとに路面に合わせて走る', '1周が長いので、ある場所は晴れ、別の場所は雨ということがよくある', '1周の半分が乾いていれば全開でよい', '濡れた区間はアクセルを全開にして早く抜ける', 'ワイパーを動かせば晴れと同じ速度で走れる'],
  ['走行中にタイヤがパンクした。どうする？', '速度を落とし、ほかの車の進路をふさがないようにピットへ戻る', '北コースは1周が長いが、コース上での作業は危険。安全にピットまで運ぶ', 'その場で止まってタイヤを交換する', '全開でピットへ急ぐ', 'コースを逆走して近道する'],
  ['黄旗の先に事故車が止まっている。正しいのは？', '黄旗区間で減速し、追い越さずに事故車の横を通る', 'マーシャルが作業していることもある。黄旗区間は減速と追い越し禁止', '事故車の手前で止まって助ける', '事故車の後ろで止まって待つ', '急いで通り抜ける'],
  ['ガードレールに当たって走れなくなった。どうする？', '安全な場所に車を止め、ガードレールの外へ避難してマーシャルの指示に従う', '北コースは走路のすぐ横がガードレール。車の中やコース上にいると後続にぶつけられる危険がある', '車の中で待つ', 'コースを歩いてピットへ戻る', '後続の車に押してもらう'],
  ['混走のレースで「速さ」より先に求められることは？', '周りの車と安全に共存すること（抜かせる・抜くの予測できる走り）', 'ニュルでは速さの違う車が同時に走る。予測できる走りが自分とほかの車を守る', '1周でも速いラップを出すこと', '誰にも抜かれないこと', 'できるだけ他車の後ろに付くこと'],
  ['青旗が振られたのに道を譲らず、何度もふさいだら？', 'ペナルティの対象になりうる', '青旗を無視し続けると、審査委員会からタイムペナルティなどを科されることがある', '何もない', '後ろの車がペナルティ', '順位が上がる'],
  ['NLS や24時間レースで北コースを走るのに必要な資格は？', 'DMSB Permit Nordschleife（DPN）', '北コースのレースには、国際ライセンスとは別に、北コース専用の許可（DPN）が必要', '国内Bライセンスだけ', '普通自動車免許だけ', '資格は不要'],
  ['DMSB Permit Nordschleife（2024年の規則）の区分で、GT3 などのいちばん速いクラスに乗れるのは？', 'Permit A', '2024年の規則では Permit は C・B・A の順に上がり、いちばん速いクラス（SP9 など）には A が必要（区分と対象のクラスは年ごとに見直される）', 'Permit C', 'Permit B', 'どの区分でも乗れる'],
  ['NLS（2024年）で GT3 車両が走るクラスは？', 'SP9', '2024年の NLS では GT3 は SP9 クラス。量産車に近い車は V クラス、改造車は SP クラスに分かれる', 'V3', 'SP3', 'Cup2'],
  ['NLS（ニュルブルクリンク耐久シリーズ）の1レースの長さは？', '多くは4時間（6時間のレースもある）', 'NLS はふつう4時間の耐久レース。年に一度ほど6時間のレースもある', '30分', '24時間', '10周ちょうど'],
  ['NLS や24時間レースのスタート方式は？', 'クラスごとのグループに分かれたローリングスタート', '100台以上が一度に出られないので、グループごとに時間差でローリングスタートする', '全車いっせいのスタンディングスタート', '1台ずつのタイムアタック', 'ル・マン式（走って車に乗る）'],
  ['NLS の決勝で、ピットがあるのは？', 'GP コースのピットだけ（北コースの途中にはない）', 'ピットはスタート・フィニッシュのある GP コース側だけ。北コースで止まると戻るのに1周近くかかる', '北コースの各区間', 'カルッセルの中', 'デッティンガー・ヘーエの途中'],
  ['北コースはどちら回り？', '時計回り', '北コースも GP コースも時計回りで走る', '反時計回り', '日によって変わる', 'レースごとに変わる'],
  ['北コースが開かれた（できた）のは？', '1927年', 'ニュルブルクリンクは1927年に開業した、とても古いサーキット', '1987年', '2002年', '1955年'],
  ['カルッセルはどんなコーナー？', 'コンクリートで傾けられた、回り込むヘアピン', 'カルッセルは内側がコンクリートのバンクになった有名なコーナー。バンクに乗せて回る', '長い直線', 'ジャンプのある丘', 'ピットの入口'],
  ['北コースの終盤にある、長い直線（約2km）は？', 'デッティンガー・ヘーエ', 'デッティンガー・ヘーエは北コース終盤の長い直線（約2km）。ほぼ全開で、最高速が出る場所', 'カルッセル', 'フックスレーレ', 'フルークプラッツ'],
  ['フルークプラッツ（「飛行場」の意味）で気をつけることは？', '頂上で車が浮きやすい。まっすぐな姿勢で越える', '丘の頂上で車が軽くなりジャンプする。曲がりながら越えると着地で姿勢を崩す', 'ピットの入口なので減速する', '平らな直線なので全開でよい', '追い越しが禁止されている'],
  ['北コースが「緑の地獄（グリーン・ヘル）」と呼ばれる理由は？', '森の中を走る、長くて危険なコースだから', '森に囲まれ、逃げ場が少なく、1周が長い。その厳しさからこの名で呼ばれる', 'コースが緑色に塗られているから', '緑旗がたくさん出るから', '芝生の上を走るから'],
  ['レースのない日の北コースは？', '一般の車も料金を払って走れる日がある', 'レースのない日の一部には、一般の車やバイクが走れる（ツーリストドライブ）。混み合うので事故も多い', '一年中立ち入り禁止', '自転車専用道路になる', '飛行機の滑走路になる'],
  ['ニュル24時間レースが例年開かれる時期は？', '5月〜6月ごろ', '24時間レースは例年初夏に開かれ、日が長い時期なので夜は短い', '12月', '2月', '8月の最終週に決まっている'],
  ['Code 60 は何のための仕組み？', 'レース全体を止めずに、事故車の回収やマーシャルの作業を安全にするため', '長い北コースでは SC で全体を止めると時間がかかる。危ない区間だけ速度を下げる', 'ガソリンを節約させるため', '観客が写真を撮りやすくするため', '順位をリセットするため'],
];

// 各問の出典（B8・#22）：解説の下に「出典：…」と出す。規則は年ごとに変わるので、拠りどころにした年度を書く
// （ゲーム用にやさしく言い換えているので、実際の競技では最新の規則書を確かめること）。問題文に合う最初の行を使う
const SRC = {
  isc: 'FIA 国際モータースポーツ競技規則（ISC）（2024）',
  h: 'FIA 国際モータースポーツ競技規則 付則H（2024）',
  l: 'FIA 国際モータースポーツ競技規則 付則L（2024）',
  jaf: 'JAF 国内競技規則（2024）',
  jafLic: 'JAF 国内競技規則・ライセンス規定（2024）',
  nls: 'DMSB／NLS 競技規則（2024）',
  dpn: 'DMSB Permit Nordschleife 規定（2024）',
  ring: 'ニュルブルクリンクのコース資料（公式サイトの概要）',
};
const QUIZ_SRC = {
  rules: [
    [/国内B/, SRC.jafLic],
    [/抗議|異議|パルクフェルメ|車検|ブリーフィング/, `${SRC.isc}・${SRC.jaf}`],
    [/ペナルティ|ドライブスルー|ストップ＆ゴー/, `${SRC.isc}（罰則）・${SRC.jaf}`],
    [/旗|セーフティカー|SC|FCY|シグナル|スタート|フォーメーション|ポール/, `${SRC.h}・${SRC.jaf}`],
    [/装備|HANS|FHR/, `${SRC.l}（ドライバーの装備）・${SRC.jaf}`],
    [/.*/, `${SRC.l}（サーキットでの運転の規範）・${SRC.jaf}`],
  ],
  flags: [[/.*/, `${SRC.h}（旗信号）・${SRC.jaf}（旗信号）`]],
  nring: [
    [/Code 60/, SRC.nls],
    [/Permit|資格/, SRC.dpn],
    [/レイアウト|例年/, SRC.ring],
    [/NLS|24時間|クラス|上位クラス|下位クラス|青旗|混走/, SRC.nls],
    [/黄旗|ガードレール|事故車/, `${SRC.h}・${SRC.nls}`],
    [/パンク|雨|夜間/, '運転の心得（規則の条文ではなく、北コースを走るときの助言）'],
    [/.*/, SRC.ring],
  ],
};
export const quizSource = (bank, q) => (QUIZ_SRC[bank] || QUIZ_SRC.rules).find(([re]) => re.test(q))[1];

// 問題を出題順に並べる（rand：0..1 の乱数）。選択肢もシャッフル。why：1行の解説。src：出典
export function makeQuiz(test, rand = Math.random) {
  const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const text = ([q, ok, why, ...ng]) => { const choices = shuffle([ok, ...ng]); return { q, choices, answer: choices.indexOf(ok), why, src: quizSource(test.bank, q) }; };
  if (test.bank === 'flags') {
    // 旗の絵の問題（11）と文章の問題を混ぜて出す
    const pool = shuffle([...FLAGS.map((f) => ({ f })), ...QUIZ_FLAGS.map((t) => ({ t }))]).slice(0, test.count);
    return pool.map(({ f, t }) => {
      if (t) return text(t);
      const wrong = shuffle(FLAGS.filter((x) => x !== f)).slice(0, 3).map((x) => x[2]);
      const choices = shuffle([f[2], ...wrong]);
      return { q: 'この旗の意味は？', flag: f[1], flagName: f[0], choices, answer: choices.indexOf(f[2]), why: f[3], src: quizSource('flags', f[0]) };
    });
  }
  return shuffle(quizBank(test.bank)).slice(0, test.count).map(text);
}

// 間違えた問題の復習（B8・#41）：問題の鍵（文章の問題は問題文、旗の絵の問題は 'flag:描き方'）から、もう一度出題する
// （選択肢は並べ直す。見つからない鍵＝問題の文を直したあとの古い記録は飛ばす）
export const quizKey = (q) => (q.flag ? `flag:${q.flag}` : q.q);
export function quizReview(test, keys, rand = Math.random) {
  const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const out = [];
  for (const k of keys) {
    const f = test.bank === 'flags' && k.startsWith('flag:') ? FLAGS.find((x) => `flag:${x[1]}` === k) : null;
    if (f) {
      const choices = shuffle([f[2], ...shuffle(FLAGS.filter((x) => x !== f)).slice(0, 3).map((x) => x[2])]);
      out.push({ q: 'この旗の意味は？', flag: f[1], flagName: f[0], choices, answer: choices.indexOf(f[2]), why: f[3], src: quizSource('flags', f[0]) });
      continue;
    }
    const row = quizBank(test.bank).find((r) => r[0] === k);
    if (!row) continue;
    const [q, ok, why, ...ng] = row, choices = shuffle([ok, ...ng]);
    out.push({ q, choices, answer: choices.indexOf(ok), why, src: quizSource(test.bank, q) });
  }
  return out;
}

// 筆記試験の問題の数（旗は絵の問題と文章の問題の合計）
export const quizBank = (bank) => (bank === 'nring' ? QUIZ_NRING : bank === 'flags' ? QUIZ_FLAGS : QUIZ_RULES);
export const quizSize = (bank) => quizBank(bank).length + (bank === 'flags' ? FLAGS.length : 0);
