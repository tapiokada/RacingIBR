// タイトル画面（メインメニュー）
import { NringFreeMode, NRING_AREA } from './nringfree.js';
import { el, Menu, panel } from '../ui/ui.js';
import { openSettings } from '../ui/settings.js';
import { hasSave, loadGame, newGameState, fmtMoney, loadRecords, fmtTime, loadPracticeSetup, listSlots, exportSaves, importSaves } from '../save.js';
// セーブ枠の説明（所持金・勝利数・保存日時）
const slotDesc = (st) => `${st.autoAt ? '［オート］' : `［スロット ${st.slot || 1}］`}［${diffOf(st).name}］${fmtMoney(st.money)}　${st.wins}勝　${st.savedAt ? new Date(st.savedAt).toLocaleString('ja-JP') : ''}`;
import { LAYOUTS, AREAS, PRACTICE_GROUPS, groupOfLayout } from '../data/map.js';
import { DIFFS, DIFF_IDS, diffOf, applyDiff } from '../data/difficulty.js';
import { saveSettings } from '../input.js';
import { setAiLevel } from '../ai.js';

// FREE RUN：エリアの全道路
const TOWN_SUB = {
  west: '池袋駅西口・西口公園・西一番街を含む街全体を自由に走行（北池袋入口から首都高5号・C1 へも行ける）',
  east: '池袋駅東口・サンシャイン60通り・春日通り・首都高下を含む街全体を自由に走行',
  amagasaki: 'JR尼崎駅北口〜潮江〜上坂部・塚口の街を自由に走行（国土地理院の実測データ：道路縁から測った道幅・跨線橋・建物）',
  yokohama: '山下・元町・山手・新山下・本牧ふ頭・本牧の夜の街を自由に走行（国土地理院の実測データ：道幅・丘の高低差・建物。山下ふ頭に架空の超高層ビル群「ラグーンタワー」。新山下入口から首都高 新環状へ）',
  haruna: 'ゆうすげ入口〜伊香保温泉石段街の約9kmを自由に走行（国土地理院データに基づく実寸・実標高）',
};
import { TownMode } from './town.js';
import { openLicenseCenter, saveGame as licSave } from './license.js';
// 試験・リプレイが終わったらタイトルのライセンスセンターへ（license.js は ctx.townMode を new で呼ぶので、TitleMode を返す）
function TitleBack(g, o) { if (g.story) licSave(g.story); return new TitleMode(g, { license: o.license || {} }); }
import { PracticeMode } from './practice.js';
import { TownFreeMode } from './townfree.js';
import { ReplayMode } from './replay.js';
import { getReplay, putReplay, addRecord, oldRule, ruleRecords } from '../save.js';
import { CARS, PLAYER, CAR_IDS, CAR_COLORS } from '../data/cars.js';
import { ShutoFreeMode } from './shutofree.js';
import { AmaFreeMode } from './amafree.js';
import { YokoFreeMode } from './yokofree.js';
import { getCoursePath } from '../physics/track.js';

// PRACTICE のモード：首都高 C1 の FREE RUN は 5号・竹橋JCTへ行き来できる首都高専用のモード
function practiceMode(g, o, L, kind) {
  if (kind === 'free' && L.area === 'shinkan') {
    const p = getCoursePath(L).posAt(20, 0);
    return new ShutoFreeMode(g, { ...o, area: 'shinkan', pose: { x: p.x, z: p.z, h: p.h }, speed: 0 });
  }
  if (kind === 'free' && L.area === 'c1') {
    const p = getCoursePath(L).posAt(-8, 0);
    return new ShutoFreeMode(g, { ...o, area: 'c1', lane: L.key, pose: { x: p.x, z: p.z, h: p.h }, speed: 0 });
  }
  return new PracticeMode(g, { ...o, layout: L, kind });
}
import { GLB_CREDITS } from '../render/glbCars.js';

// 地図・標高データの出典（国土地理院は出典の明示が利用の条件。OSM は ODbL の表示）
const DATA_CREDITS = [
  '国内の道路・建物・地形：出典 国土地理院（地理院タイル ベクトルタイル・標高タイル、基盤地図情報 数値標高モデル）を加工して作成',
  'ニュルブルクリンクのコース中心線：© OpenStreetMap contributors（ODbL 1.0  https://www.openstreetmap.org/copyright）',
  'ニュルブルクリンク周辺の標高：AWS Terrain Tiles（EU-DEM・SRTM ほか由来）',
];
// クレジットのライセンス名 → ライセンス本文の URL
const licUrl = (c) => { const m = c.match(/CC (BY(?:-NC)?(?:-SA)?) 4\.0/); return m ? `  https://creativecommons.org/licenses/${m[1].toLowerCase()}/4.0/` : ''; };
import { openFullTune } from '../ui/fulltune.js';
import { buildSpec } from '../physics/spec.js';
import { ALL_RIVALS, RIVAL_BY_ID } from '../data/rivals.js';
import { ARCADE_LAYOUTS, defaultLaps, MAX_RIVALS, GRID_MODES, autoRivals, arcadeGrid, rivalRating, levelTarget } from '../data/arcade.js';
import { RaceWeekendMode } from './raceweekend.js';

// ARCADE の設定（タイトルに戻っても残す）
const arcadeState = { car: null, layout: null, laps: 3, grid: 'last', count: 7, level: 5, rivals: null };

export class TitleMode {
  constructor(game, sub = null) { this.game = game; this.sub = sub; }

  enter() {
    const g = this.game;
    g.audio.playBgm('town');
    g.setArea('west');
    g.world.setCourse(null);
    this.ang = 0;
    this.root = el('div', { class: 'screen title' });
    this.logo = el('div', { class: 'logo' },
      el('div', { class: 'logo-main' }, 'RACING IBR'),
      el('div', { class: 'logo-sub' }, '西池袋ナイトレーサーズ'),
      el('div', { class: 'logo-ver' }, 'v0.1 — Encounter Battle Build'));
    this.menuWrap = el('div', { class: 'title-menu' });
    // タイトルには1行だけ。全文はメインメニューの CREDITS に
    this.credits = el('small', {}, el('br'), '3Dモデルのクレジットは CREDITS へ');
    this.root.append(this.logo, this.menuWrap, el('div', { class: 'title-foot' }, '↑↓ 選択　←→ 値の変更　Enter 決定　Esc 戻る　｜　クリック操作も可', this.credits));
    g.ui.appendChild(this.root);
    if (this.sub === 'practice') this.showPractice();
    else if (this.sub?.license) { this.showMain(); this.licenseChallenge(this.sub.license); }
    else if (this.sub === 'arcade' && arcadeState.layout) this.arcadeSetup();
    else this.showMain();
  }

  setMenu(items, onBack, title, index = null) {
    if (this.menu) this.menu.destroy();
    this.menuWrap.innerHTML = '';
    if (title) this.menuWrap.appendChild(el('div', { class: 'menu-title' }, title));
    this.credits.style.display = title ? 'none' : '';
    this.menuWrap.classList.toggle('tall', !!title);
    this.menu = new Menu(this.game, items, { onBack, index });
    this.menuWrap.appendChild(this.menu.root);
  }

  // タイトルからライセンス試験（B1）：いちばん新しいセーブを読み、取得済みの段階だけ受けられる。終わるとタイトルのここへ戻る
  licenseChallenge(sel) {
    const g = this.game, save = hasSave() ? loadGame() : null;
    if (!save) return;
    g.story = structuredClone(save);
    g.story._chAuto = !!save.autoAt;
    if (this.menu) { this.menu.destroy(); this.menu = null; }
    this.menuWrap.innerHTML = '';
    openLicenseCenter(g, {
      ...sel, challenge: true, returnPos: { area: 'west', x: 0, z: 0, h: 0 }, townMode: TitleBack,
      onClose: () => { g.input.pressed.clear(); this.showMain(); },
    });
  }

  showMain() {
    this.setMenu([
      { label: 'STORY', sub: 'レーシングRPGモード', action: () => this.showStory() },
      { label: 'ARCADE', sub: '好きなサーキットでストーリーのライバル最大7台とレース', action: () => this.arcadeStart() },
      { label: 'PRACTICE', sub: 'タイムアタック／フリーラン', action: () => this.showPractice() },
      { label: 'LICENSE CHALLENGE', sub: hasSave() ? '取得済みの段階の試験に再挑戦（記録はいちばん新しいセーブと共通）' : 'ストーリーのセーブが必要です', disabled: !hasSave(), action: () => this.licenseChallenge({}) },
      { label: 'COMMON SETTING', sub: 'キー配置・操作設定', action: () => this.showSettings() },
      { label: 'CREDITS', sub: '3Dモデルの出典', action: () => this.showCredits() },
    ]);
  }

  showCredits() {
    this.setMenu([{ label: '戻る', action: () => this.showMain() }], () => this.showMain(), 'CREDITS');
    const list = el('div', { class: 'credits-list' }, ...GLB_CREDITS.map((c) => el('div', {}, c + licUrl(c))),
      el('div', { class: 'credits-note' }, '3Dモデルはいずれもゲーム用に縮尺・向き・車輪分離・圧縮を変更しています。'),
      el('div', { class: 'credits-head' }, '地図・標高データ'),
      ...DATA_CREDITS.map((c) => el('div', {}, c)));
    this.menuWrap.insertBefore(list, this.menu.root);
  }

  showStory() {
    const save = hasSave() ? loadGame() : null;
    this.setMenu([
      { label: 'NEW GAME', sub: '黒碕カケルと86-GRの物語を始める（セーブする枠を選ぶ）', action: () => this.pickSlot('new') },
      {
        label: 'CONTINUE', disabled: !save,
        sub: save ? `いちばん新しいセーブから　${slotDesc(save)}` : 'セーブデータなし',
        action: () => this.startStory(save),
      },
      { label: 'LOAD', disabled: !save, sub: 'セーブ枠（3枠）とオートセーブから選ぶ', action: () => this.pickSlot('load') },
      { label: 'セーブの書き出し・読み込み', sub: '全部の枠を JSON ファイルに保存／ファイルから戻す（別のブラウザ・PC へ移すときに）', action: () => this.saveIO() },
      { label: '戻る', action: () => this.showMain() },
    ], () => this.showMain(), 'STORY');
  }

  // セーブ枠を選ぶ（new：新しく始める枠 / load：読み込む枠）
  pickSlot(kind) {
    const back = () => this.showStory();
    const rows = listSlots().filter(({ n }) => kind === 'load' || n !== 'auto');
    this.setMenu([
      ...rows.map(({ n, st }) => ({
        label: n === 'auto' ? 'オートセーブ' : `スロット ${n}`,
        sub: st ? slotDesc(st) : '空き',
        disabled: kind === 'load' && !st,
        action: () => {
          if (kind === 'load') { this.startStory(st); return; }
          const go = () => this.pickDiff(n, () => this.pickSlot(kind));
          if (!st) { go(); return; }
          this.setMenu([
            { label: `はい（スロット ${n} で最初から）`, sub: 'この枠のデータは、次にこの枠へ保存したときに上書きされます', action: go },
            { label: 'いいえ', action: () => this.pickSlot(kind) },
          ], () => this.pickSlot(kind), `スロット ${n} で NEW GAME を始めますか？`);
        },
      })),
      { label: '戻る', action: back },
    ], back, kind === 'load' ? 'LOAD' : 'NEW GAME — セーブする枠');
  }

  // 難易度を選んで始める（A9）。設定（アシスト・AI・レース規則・タイヤ）にまとめて入り、失敗の重さ・週の挑戦回数はこのセーブに残る
  pickDiff(n, back) {
    this.setMenu([
      ...DIFF_IDS.map((id) => ({
        label: DIFFS[id].name + (id === 'standard' ? '（おすすめ）' : ''), sub: DIFFS[id].sub,
        action: () => {
          applyDiff(this.game.settings, id); saveSettings(this.game.settings); setAiLevel(this.game.settings.aiLevel);
          const ns = newGameState(); ns.slot = n; ns.diff = id; this.startStory(ns);
        },
      })),
      { label: '戻る', action: back },
    ], back, `NEW GAME — 難易度（スロット ${n}）　アシスト・AI・レース規則はあとから設定で1つずつ変えられます`, DIFF_IDS.indexOf('standard'));
  }

  saveIO() {
    const back = () => this.showStory();
    const status = (msg) => this.setMenu([{ label: 'OK', action: back }], back, msg);
    this.setMenu([
      {
        label: '書き出す', sub: '全部の枠を1つの JSON ファイルとしてダウンロード', disabled: !hasSave(),
        action: () => {
          const blob = new Blob([exportSaves()], { type: 'application/json' });
          const a = el('a', { href: URL.createObjectURL(blob), download: `racing-ibr-save-${new Date().toISOString().slice(0, 10)}.json` });
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
          status('書き出しました');
        },
      },
      {
        label: '読み込む', sub: '書き出したファイルを選ぶ。ファイルに入っている枠は上書きされます',
        action: () => {
          const inp = el('input', { type: 'file', accept: '.json,application/json' });
          inp.onchange = () => {
            const f = inp.files?.[0];
            if (!f) return;
            f.text().then((t) => { const n = importSaves(t); status(`${n}枠を読み込みました`); }).catch((e) => status(`読み込めませんでした：${e.message}`));
          };
          inp.click();
        },
      },
      { label: '戻る', action: back },
    ], back, 'セーブの書き出し・読み込み');
  }

  startStory(state) {
    const g = this.game;
    g.story = structuredClone(state);
    delete g.story._chAuto;
    // 大黒PA（首都高 新環状）でセーブしたときは PA から
    if (g.story.area === 'shinkan' && g.story.pos) { const p = g.story.pos; g.story.area = 'west'; g.transition(() => g.setMode(new ShutoFreeMode(g, { story: true, area: 'shinkan', pose: p, speed: 0 }))); return; }
    // ニュルブルクリンク 北コース（T13 の GS）でセーブしたときは T13 から
    if (g.story.area === NRING_AREA && g.story.pos) { const p = g.story.pos; g.story.area = 'west'; g.transition(() => g.setMode(new NringFreeMode(g, { pose: p }))); return; }
    g.transition(() => g.setMode(new TownMode(g)));
  }

  showPractice() {
    this.setMenu([
      { label: 'TIME ATTACK', sub: 'セクタータイム・リプレイを記録', action: () => this.pickLayout('ta') },
      { label: 'FREE RUN', sub: 'タイムを気にせず自由に走行', action: () => this.pickLayout('free') },
      { label: 'RECORDS / REPLAY', sub: '記録の確認とリプレイ再生', action: () => this.pickLayout('rec') },
      { label: '戻る', action: () => this.showMain() },
    ], () => this.showMain(), 'PRACTICE');
  }

  // コース選択：エリア → レイアウト → 向き（順走・逆走など）
  kindTitle(kind) { return kind === 'ta' ? 'TIME ATTACK' : kind === 'free' ? 'FREE RUN' : 'RECORDS'; }

  pickLayout(kind, selId = null) {
    this.back = () => this.pickLayout(kind, selId);
    const groups = PRACTICE_GROUPS.map((G) => ({ G, layouts: LAYOUTS.filter((L) => groupOfLayout(L) === G.id) }))
      .filter(({ G, layouts }) => layouts.length || (kind === 'free' && G.town));
    this.setMenu([
      ...groups.map(({ G, layouts }) => {
        const n = new Set(layouts.map((L) => L.base)).size;
        return { label: G.name, sub: `${G.sub}　｜　${n}レイアウト${kind === 'free' && G.town ? '＋全道路' : ''}`, action: () => this.pickBase(kind, G) };
      }),
      { label: '戻る', action: () => this.showPractice() },
    ], () => this.showPractice(), `${this.kindTitle(kind)} — エリア選択`, selId ? groups.findIndex(({ G }) => G.id === selId) : null);
  }

  pickBase(kind, G, selBase = null) {
    this.back = () => this.pickBase(kind, G, selBase);
    const recs = loadRecords();
    const layouts = LAYOUTS.filter((L) => groupOfLayout(L) === G.id);
    const bases = [...new Set(layouts.map((L) => L.base))].map((b) => layouts.filter((L) => L.base === b));
    const bestOf = (Ls) => { const t = Ls.map((L) => ruleRecords(recs[L.key])[0]?.best).filter((x) => x != null); return t.length ? Math.min(...t) : null; }; // 旧ルールの記録は数えない（B15）
    const go = (L) => (kind === 'rec' ? this.showRecords(L) : this.pickSetup(kind, L));
    const town = kind === 'free' && G.town ? [{ label: `${G.name}（全道路）`, sub: TOWN_SUB[G.town], action: () => this.pickSetup('town', null, G.town) }] : [];
    this.setMenu([
      ...town,
      ...bases.map((Ls) => ({
        label: Ls[0].baseName,
        sub: `${Ls[0].course.desc}　${Ls.length > 1 ? `（${Ls.map((L) => L.dirName).join('／')}）` : ''}BEST ${fmtTime(bestOf(Ls))}`,
        action: () => { this.back = () => this.pickBase(kind, G, Ls[0].base); if (Ls.length > 1) this.pickDir(kind, G, Ls); else go(Ls[0]); },
      })),
      { label: '戻る', action: () => this.pickLayout(kind, G.id) },
    ], () => this.pickLayout(kind, G.id), `${this.kindTitle(kind)} — ${G.name} — レイアウト選択`, selBase ? town.length + bases.findIndex((Ls) => Ls[0].base === selBase) : null);
  }

  pickDir(kind, G, Ls) {
    this.back = () => this.pickDir(kind, G, Ls);
    const recs = loadRecords();
    this.setMenu([
      ...Ls.map((L) => ({
        label: L.dirName, sub: `BEST ${fmtTime(ruleRecords(recs[L.key])[0]?.best)}`,
        action: () => (kind === 'rec' ? this.showRecords(L) : this.pickSetup(kind, L)),
      })),
      { label: '戻る', action: () => this.pickBase(kind, G, Ls[0].base) },
    ], () => this.pickBase(kind, G, Ls[0].base), `${this.kindTitle(kind)} — ${Ls[0].baseName} — 向き`);
  }

  pickSetup(kind, L, area = 'west') {
    this.pickCar((o) => this.startPractice(kind, L, area, o), () => this.goBack(kind), `${L ? L.name : AREAS[area].name + '（全道路）'} — マシン選択`);
  }

  startPractice(kind, L, area, o) {
    const g = this.game;
    g.transition(() => g.setMode(kind === 'town'
      ? (area === 'amagasaki' ? new AmaFreeMode(g, { ...o }) : area === 'yokohama' ? new YokoFreeMode(g, { ...o }) : new TownFreeMode(g, { ...o, area }))
      : practiceMode(g, o, L, kind)));
  }

  goBack(kind) { if (this.back) this.back(); else this.pickLayout(kind === 'town' ? 'free' : kind); }

  // マシン選択（PRACTICE・ARCADE 共通）：onPick({ carId, equipped, color, setup, setupKey })
  pickCar(onPick, back, title) {
    const save = hasSave() ? loadGame() : null;
    const car = save ? save.garage[save.active] : null;
    const again = () => this.pickCar(onPick, back, title);
    const keyed = (carId, equipped, color, setupKey, baseSetup = null) => onPick({ carId, equipped, color, setup: loadPracticeSetup(setupKey) || baseSetup, setupKey });
    this.setMenu([
      { label: 'ストーリーのマシン', disabled: !car, sub: car ? `${CARS[car.carId].name}　セーブデータのチューニング状態で走行` : 'セーブデータなし', action: () => keyed(car.carId, { ...car.equipped }, car.color, 'story', car.setup || null) },
      { label: 'ノーマル 86-GR', sub: CARS[PLAYER.car].ref + ' 相当', action: () => keyed(PLAYER.car, { ...CARS[PLAYER.car].stock }, PLAYER.color, 'stock') },
      { label: 'ノーマル車（車種を選ぶ）', sub: `全${CAR_IDS.length}車種の純正状態から選んで走行`, action: () => this.pickCarModel((id) => onPick({ carId: id, equipped: { ...CARS[id].stock }, color: CAR_COLORS[id], setup: null, setupKey: null }), again, '車種選択（ノーマル）') },
      { label: 'フルチューン（車種を選ぶ）', sub: `全${CAR_IDS.length}車種から選び、全パーツから自由に装着 → セッティング。組んだ内容は車種ごとに保存`, action: () => this.pickCarModel((id) => this.fullTune(id, onPick), again, '車種選択（フルチューン）') },
      { label: '戻る', action: back },
    ], back, title);
  }

  pickCarModel(go, back, title) {
    this.setMenu([
      ...CAR_IDS.map((id) => ({ label: CARS[id].name, sub: `${CARS[id].ref}　${CARS[id].driveName || CARS[id].drive}・${CARS[id].mass}kg`, action: () => go(id) })),
      { label: '戻る', action: back },
    ], back, title);
  }

  // フルチューン：パーツ（ショップと同じ画面・全パーツ無料）→ セッティング → onPick
  fullTune(carId, onPick) {
    if (this.menu) this.menu.destroy();
    this.menuWrap.innerHTML = '';
    this.root.style.display = 'none';
    openFullTune(this.game, carId, (o) => { this.root.style.display = ''; onPick(o); });
  }

  // ---------------- ARCADE ----------------
  arcadeStart() {
    this.pickCar((car) => { arcadeState.car = car; arcadeState.rivals = null; this.arcadeCourse(); }, () => this.showMain(), 'ARCADE — マシン選択');
  }

  arcadeCourse(selBase = null) {
    const bases = [...new Set(ARCADE_LAYOUTS.map((L) => L.base))].map((b) => ARCADE_LAYOUTS.filter((L) => L.base === b));
    const back = () => this.arcadeStart();
    this.setMenu([
      ...bases.map((Ls) => ({
        label: Ls[0].baseName, sub: Ls[0].base === 'nring' ? 'ドイツ・アイフェル山地。GPコース・北コース（約20.8km）・24時間耐久コース（約25km）' : Ls[0].course.desc,
        action: () => (Ls.length > 1 ? this.setMenu([
          ...Ls.map((L) => ({ label: L.dirName, sub: L.base === 'nring' ? L.course.desc : undefined, action: () => this.arcadeSetup(L) })),
          { label: '戻る', action: () => this.arcadeCourse(Ls[0].base) },
        ], () => this.arcadeCourse(Ls[0].base), `ARCADE — ${Ls[0].baseName} — ${Ls[0].base === 'nring' ? 'コース' : '向き'}`) : this.arcadeSetup(Ls[0])),
      })),
      { label: '戻る', action: back },
    ], back, 'ARCADE — コース選択', selBase ? bases.findIndex((Ls) => Ls[0].base === selBase) : null);
  }

  // レース設定：周回数・スタート位置・台数・自動選択の強さ・ライバル（1台ずつ選ぶ／自動）
  arcadeSetup(L = arcadeState.layout, sel = null) {
    const A = arcadeState;
    if (L !== A.layout) { A.layout = L; A.laps = defaultLaps(L); }
    const pr = buildSpec(A.car.carId, A.car.equipped, A.car.setup || null).rating;
    if (!A.rivals) A.rivals = autoRivals(A.count, A.level, pr);
    const re = (label) => this.arcadeSetup(L, label);
    const cl = (v, a, b) => Math.max(a, Math.min(b, v));
    const gm = () => GRID_MODES.find((m) => m.id === A.grid);
    const items = [
      { get label() { return `周回数：◀ ${A.laps}周 ▶`; }, sub: '←→で変更', adjust: (d) => { A.laps = cl(A.laps + d, 1, 20); } },
      { get label() { return `スタート位置：◀ ${gm().name} ▶`; }, get sub() { return gm().desc; }, adjust: (d) => { const i = GRID_MODES.indexOf(gm()); A.grid = GRID_MODES[(i + d + GRID_MODES.length) % GRID_MODES.length].id; } },
      { label: `ライバルの台数：◀ ${A.rivals.length}台 ▶`, sub: `1〜${MAX_RIVALS}台（増やした分は自動で選ぶ）`, adjust: (d) => { const n = cl(A.rivals.length + d, 1, MAX_RIVALS); A.count = n; A.rivals = n < A.rivals.length ? A.rivals.slice(0, n) : autoRivals(n, A.level, pr, A.rivals); setTimeout(() => re(`ライバルの台数：◀ ${n}台 ▶`)); } },
      { get label() { return `自動で選ぶ強さ：◀ Lv${A.level} ▶`; }, get sub() { return `Lv5 が自分の車（戦闘力 ${pr}）と同じくらい。目安の戦闘力 ${Math.round(levelTarget(pr, A.level))}`; }, adjust: (d) => { A.level = cl(A.level + d, 1, 10); } },
      { label: 'ライバルを自動で選ぶ', sub: `強さ Lv${A.level} で ${A.rivals.length}台を選び直す`, action: () => { A.rivals = autoRivals(A.rivals.length, A.level, pr); re('ライバルを自動で選ぶ'); } },
      ...A.rivals.map((id, k) => { const r = RIVAL_BY_ID[id]; return { label: `ライバル${k + 1}：${r.name}`, sub: `${CARS[r.car].name}　戦闘力 ${rivalRating(id)}　${r.team}　（Enter で変更）`, action: () => this.arcadePickRival(k, pr) }; }),
      { label: 'レース開始', sub: `${L.name}　${A.laps}周・${A.rivals.length + 1}台　スタンディングスタート`, action: () => this.arcadeGo() },
      { label: '戻る', action: () => this.arcadeCourse(L.base) },
    ];
    this.setMenu(items, () => this.arcadeCourse(L.base), `ARCADE — ${L.name}　｜　${CARS[A.car.carId].name}（戦闘力 ${pr}）`, sel);
  }

  arcadePickRival(k, pr) {
    const A = arcadeState;
    const others = A.rivals.filter((_, i) => i !== k);
    const list = ALL_RIVALS.filter((r) => !others.includes(r.id)).sort((a, b) => rivalRating(b.id) - rivalRating(a.id));
    const back = () => this.arcadeSetup(A.layout, `ライバル${k + 1}：${RIVAL_BY_ID[A.rivals[k]].name}`);
    const cur = list.findIndex((r) => r.id === A.rivals[k]);
    this.setMenu([
      ...list.map((r) => ({ label: `${r.name}（${r.team}）`, sub: `${CARS[r.car].name}　戦闘力 ${rivalRating(r.id)}　${AREAS[r.area]?.name || (r.area === 'nring' ? 'ニュルブルクリンク' : '')}`, action: () => { A.rivals[k] = r.id; back(); } })),
      { label: '戻る', action: back },
    ], back, `ライバル${k + 1}を選ぶ（戦闘力の高い順。あなた：${pr}）`, cur);
  }

  arcadeGo() {
    const g = this.game, A = arcadeState;
    const pr = buildSpec(A.car.carId, A.car.equipped, A.car.setup || null).rating;
    const wk = { layout: A.layout, entrants: [...A.rivals], laps: A.laps, grid: arcadeGrid(A.grid, A.rivals, pr), done: {}, money: null,
      arcade: { car: A.car, back: () => new TitleMode(g, 'arcade') } };
    g.transition(() => g.setMode(new RaceWeekendMode(g, { wk, phase: 'race' })), 450);
  }

  // 記録（B2）：車種で絞り込み（◀▶）、ゴーストの書き出し・読み込み（JSON。友だちの走りと競える）
  showRecords(L, carF = null) {
    const all = loadRecords()[L.key] || [];
    const cars = [...new Set(all.map((r) => r.carId))];
    const list = carF ? all.filter((r) => r.carId === carF) : all;
    if (this.menu) this.menu.destroy();
    this.menuWrap.innerHTML = '';
    const table = el('table', { class: 'rec-table' },
      el('tr', {}, el('th', {}, '#'), el('th', {}, '車種'), el('th', {}, 'BEST LAP'), el('th', {}, 'S1'), el('th', {}, 'S2'), el('th', {}, 'S3'), el('th', {}, 'TOTAL'), el('th', {}, '日時'), el('th', {}, '')));
    list.forEach((r, i) => {
      // 旧ルール（B15 の物理の変更より前）の記録は後ろにまとめて、見出しを付ける
      if (oldRule(r) && (i === 0 || !oldRule(list[i - 1]))) table.appendChild(el('tr', {}, el('td', { colspan: '9', class: 'hint' }, '旧ルールの記録（車の個性とパーツの効き方の調整より前。今の順位とは別）')));
      const bi = r.laps.indexOf(r.best);
      const sec = r.sectors[bi] || [];
      const btn = el('button', { class: 'mini-btn' }, '▶ リプレイ');
      btn.onclick = async () => {
        const rep = await getReplay(r.id);
        if (!rep) { btn.textContent = 'データなし'; return; }
        const g = this.game;
        g.transition(() => g.setMode(new ReplayMode(g, { layout: L, replay: rep, record: r, back: () => new TitleMode(g, 'practice') })));
      };
      const ex = el('button', { class: 'mini-btn' }, '書き出す');
      ex.onclick = async () => {
        const rep = await getReplay(r.id);
        if (!rep) { ex.textContent = 'データなし'; return; }
        const blob = new Blob([JSON.stringify({ kind: 'ibr-ghost', v: 1, layoutKey: L.key, record: r, replay: { ...rep, data: Array.from(rep.data, (x) => Math.round(x * 1000) / 1000) } })], { type: 'application/json' });
        const a = el('a', { href: URL.createObjectURL(blob), download: `ghost_${L.key}_${r.carId}_${r.best.toFixed(3)}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      };
      table.appendChild(el('tr', {}, el('td', {}, oldRule(r) ? '旧' : String(ruleRecords(all).indexOf(r) + 1)), el('td', {}, (CARS[r.carId]?.name || r.carId) + (r.imported ? '（読込）' : '')), el('td', { class: 'hl' }, fmtTime(r.best)), el('td', {}, fmtTime(sec[0])), el('td', {}, fmtTime(sec[1])), el('td', {}, fmtTime(sec[2])), el('td', {}, fmtTime(r.total)), el('td', {}, new Date(r.date).toLocaleString('ja-JP')), el('td', {}, btn, ex)));
    });
    const cycle = (d) => { const opts = [null, ...cars], i = opts.indexOf(carF); off(); this.showRecords(L, opts[(i + d + opts.length) % opts.length]); };
    const filt = el('div', { class: 'hint' }, el('button', { class: 'mini-btn', onclick: () => cycle(-1) }, '◀'), `　車種：${carF ? CARS[carF]?.name || carF : 'すべて'}（${list.length}件）　`, el('button', { class: 'mini-btn', onclick: () => cycle(1) }, '▶'), '　ゴースト：TIME ATTACK で同じ車種の1位（無ければコースレコード）のベストラップが走ります（G キーで ON/OFF）');
    const msg = el('div', { class: 'hint' });
    const imp = el('button', { class: 'mini-btn' }, 'ゴーストを読み込む');
    imp.onclick = () => {
      const inp = el('input', { type: 'file', accept: '.json,application/json' });
      inp.onchange = async () => {
        try {
          const o = JSON.parse(await inp.files[0].text());
          if (o.kind !== 'ibr-ghost' || !o.record || !o.replay?.data) throw new Error('ゴーストのファイルではありません');
          if (o.layoutKey !== L.key) throw new Error(`別のコースのゴーストです（${o.layoutKey}）`);
          if (!CARS[o.record.carId]) throw new Error('知らない車種です');
          const id = `${L.key}_imp_${Date.now()}`, rec = { ...o.record, id, imported: true };
          await putReplay(id, { ...o.replay, data: new Float32Array(o.replay.data) });
          addRecord(L.key, rec);
          off(); this.showRecords(L, carF);
        } catch (e) { msg.textContent = `読み込めませんでした：${e.message}`; }
      };
      inp.click();
    };
    const back = el('button', { class: 'menu-item small' }, '戻る');
    back.onclick = () => { off(); this.goBack('rec'); };
    const off = this.game.input.onKey((e) => {
      if (e.code === 'Escape') { off(); this.goBack('rec'); }
      else if (e.code === 'ArrowLeft') cycle(-1);
      else if (e.code === 'ArrowRight') cycle(1);
    });
    this.menu = { destroy: () => off() };
    this.menuWrap.appendChild(panel(`${L.name} — 記録`, filt, list.length ? table : el('div', { class: 'hint' }, 'まだ記録がありません'), el('div', {}, imp), msg, back));
  }

  showSettings() {
    if (this.menu) this.menu.destroy();
    this.menuWrap.innerHTML = '';
    this.root.style.display = 'none';
    openSettings(this.game, () => { this.root.style.display = ''; this.showMain(); });
  }

  update(dt) {
    this.ang += dt * 0.05;
    const cam = this.game.rig.camera;
    const cx = 60, cz = -40;
    cam.position.set(cx + Math.cos(this.ang) * 420, 150, cz + Math.sin(this.ang) * 420);
    cam.lookAt(cx, 0, cz);
    cam.fov = 55; cam.updateProjectionMatrix();
  }

  exit() { if (this.menu) this.menu.destroy(); }
}
