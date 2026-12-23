// TEAM OVERTAKE 本編（EQ001〜EQ034）のゲーム側の設定
// 本文・タイトル・目的表示は src/data/eventquests.js（原稿から自動生成）。ここは「どこで始まるか」「何を走るか」「報酬」だけ。
//   at：開始マーカーの場所（EQ_SPOTS）。anywhere の場所（ガレージ・企業・サーキット）はポーズメニューの「本編」からも始められる
//   drive：走行回の内容（無いものは会話・読み物の回）。preUntil：この一文までを走行前に読む（以降は走行後）
//   reward：走行回の少額報酬（会話回は無し）。スポンサーの支援金は参戦資金へ（src/data/team.js。EQ020 で最初の契約）
//   milestone：チームの記録に残る到達点
//   type・objective：原稿の種類・目的を、足した走行に合わせて上書き（本文の画面の見出しと目的の表示）
//   bridge：原稿に無い、走行への橋渡しの本文（B17・#44）。{ pre：走行の直前に読む段落, post：走行のすぐあとに読む段落 }
//     原稿（eventquests.js は自動生成）には手を入れず、preUntil の位置に差し込む（preUntil が無ければ本文の頭）。eqParas() で合わせる
//   短い走行（B17・#44）：読むだけの回が3話以上続かないよう、6話に慣らし・試し・デモの短い走行を足した。どれも条件はゆるく、失敗は再挑戦
//     kind 'street'：街の中を目的地まで走る（依頼と同じ QuestRunner。制限時間はゆるめ、ゲージなし）
//   drive.goal：短い走行の課題（第5段階 B17。「2周走るだけ」にしない）。条件はゆるく、走行前の説明・走行中の HUD に出し、満たせなければ再挑戦。
//     判定は goalCheck（tools/story_drive_test.mjs で確かめる）。type：
//       'consist' { tol }       … 周回のタイムの差（最速と最遅）が tol 秒以内（一定のペースで回る）
//       'lap'     { max, lap? } … ベストラップ（lap を書けばその周）が max 秒以内
//       'clean'   { laps? }     … 指定の周（省略で全部の周）に壁へ強く当てない（速度の変化 GOAL_HIT_DV m/s を超える接触が無い）
//       'hits'    { max }       … 街の走行：強い接触が max 回まで（1秒以内の続けての接触は1回）
//   merge・cut（第6段階 C2〜C4。本文の短縮）：その話は単独では始めない（マーカーを出さない・nextEQ が飛ばす）。id は消さない
//     merge：'EQ002' … その話の本文を統合先の話に続けて読む（前の話なら統合先の走行の前、後ろの話なら統合先の最後）。チームの記録も統合先へ
//     cut  ：'EQ002' … 削除した話（幕間・繰り返し）。あらすじ1行（src/data/story_short.js の summary）を、この話の完了のときに出す
//     どちらも、指定した話を完了したときに「完了」として記録する（部の関門・写真・スポンサー・古いセーブが壊れない）。fillSkippedEQ
//     本文：設定「本文：短縮版（初期値）／全文」。短縮版は src/data/story_short.js、全文は原稿（統合した話は全文をつなげる）。回想では削除した話も全文で読める

// 開始マーカーを置く場所（街のエリア・道路ノード）。名前は架空
export const EQ_SPOTS = {
  livehouse: { area: 'west', node: 'Q2', toward: 'Q1', name: '西池袋のライブハウス 裏口', anywhere: false },
  garage: { area: 'west', node: 'Y2', toward: 'Y3', name: 'ガレージ（山手通り沿い）', anywhere: true },
  street: { area: 'west', node: 'G1', toward: 'G2', name: '池袋 劇場通り', anywhere: false },
  office: { area: 'east', node: 'MJ_1', toward: 'GR0', name: '東池袋のオフィスビル（企業の会議室）', anywhere: true },
  haruna: { area: 'haruna', node: 'HR60', toward: 'HR61', name: '榛名山 中腹の駐車帯', anywhere: false },
  circuit: { area: 'west', node: 'Y2', toward: 'Y3', name: 'ガレージ（サーキットへ出発）', anywhere: true },
};

export const EQ_SETUP = {
  EQ001: { at: 'livehouse' },
  EQ002: { at: 'circuit', objective: '専用の練習セッションを完走し、ゼロと二台分の車載映像を比較する。そのあと、ゼロにニュルの目標を話す。順位条件なし。', drive: { kind: 'laps', layout: 'tsukuba_2000', laps: 3, label: '練習走行（3周）' }, reward: 50000 },
  EQ003: { at: 'circuit', merge: 'EQ002' }, // 第6段階 C3：EQ002 の走行のあとに続けて読む
  EQ004: { at: 'garage', cut: 'EQ002' }, // 第6段階 C2：ゼロの幕間。あらすじ1行（全文は回想で）
  // ゼロ視点。何も買わずに話したあと、今の車のまま慣らしの2周（話の最後の「合鍵」の前）
  EQ005: { at: 'garage', type: '会話・走行', objective: 'ゼロとチューニングの構想を話し合い、今の車のまま慣らしの2周を、一定のペース（2周のタイム差 3秒以内。1周目はスタートの 5秒を引いて比べる）で走る。',
    drive: { kind: 'laps', layout: 'tsukuba_2000', laps: 2, label: '今の車のまま慣らし（2周）', goal: { type: 'consist', tol: 3.0, startLoss: 5.0, text: '慣らし：2周のタイム差を 3秒以内に（攻めずに、同じペースで。1周目はスタートの 5秒を引いて比べる）' } }, preUntil: '「これ、次にあたしが来たときの分ね」', reward: 30000,
    bridge: {
      pre: [
        'その週末、彼の土曜の二十五分に、あたしもついていった。',
        '「タービンの話は、今の車を知ってからね。二周だけ、何も考えずに回ってきて」',
        '「慣らしかよ」',
        '「慣らし。夢は、そのあとで盛ればいい」',
      ],
      post: [
        'ピットに戻ってきた彼は、ヘルメットを脱ぐ前に言った。',
        '「……今のままでも、まだ全然使い切れてねえな」',
        '「でしょ。夢を盛るのは、もう少し先」',
      ],
    } },
  EQ006: { at: 'circuit', cut: 'EQ005' }, // C2：ゼロの幕間
  EQ007: { at: 'garage' },
  // カルマが「曲がらない」の場所を見るための確認走行（最初の段落のあと）
  EQ008: { at: 'garage', type: '整備相談・走行', objective: 'カルマの前で確認の2周を走り（2周目は壁に当てずに）、車の曲がり方について整備方針の説明を聞いて、整備を正式に頼む。', milestone: '天城カルマに整備を正式に依頼した',
    drive: { kind: 'laps', layout: 'tsukuba_2000', laps: 2, label: '曲がり方の確認走行（2周）', goal: { type: 'clean', laps: [2], text: '確認走行：計測の2周目は壁に当てない（データを取る周）' } }, preUntil: 'どう動いたかを順に聞く。', reward: 30000,
    bridge: {
      pre: [
        '「言葉だけだと、半分しかわかりません。二周、走ってもらえますか。私はピットで見ています」',
        'カルマはタブレットを抱えて、ピットウォールの端に立った。',
      ],
      post: [
        '戻ると、カルマは二周分の速度と舵角を画面に並べていた。',
        '「ヘアピンの立ち上がりで、前が逃げてますね。カケルさんの『曲がらない』とゼロさんの『曲がらない』は、場所が違います」',
        'ゼロと顔を見合わせた。二人とも、同じ文句だと思っていた。',
      ],
    } },
  EQ009: { at: 'garage', merge: 'EQ008' }, // C3：EQ008 の走行のあとに続けて読む（チームの記録は EQ008 へ）
  EQ010: { at: 'garage' },
  // 役割表を書く前に、二人で交代して走ってみる（本文の頭）
  EQ011: { at: 'garage', type: '調査・走行', objective: '二人で交代して2周ずつ走ってみて（カケルの2周目は 1分35秒以内）、役割表の不足を確認し、カルマから兄の手掛かりを聞く。',
    drive: { kind: 'laps', layout: 'tsukuba_2000', laps: 2, label: '交代の試し走行（2周）', goal: { type: 'lap', lap: 2, max: 95, text: '交代の試し：疲れてきた2周目も 1分35秒以内で' } }, reward: 30000,
    bridge: {
      pre: [
        '役割表を作る前に、確かめておきたいことがあった。二人で交代して、二周ずつ。降りたあと、どれだけ休みが要るか。',
        '「時計はあたしが持つ。先にカケルね」',
      ],
      post: [
        '二周で、腕が重くなった。降りてきたゼロも、ペットボトルを半分空けてから口をきいた。',
        '二十四時間を二人で回すなら、これを何十回も繰り返す。',
      ],
    } },
  EQ012: { at: 'haruna', merge: 'EQ013' }, // C3：EQ013 のバトルの前に読む
  // 原作どおりカナタが先着する専用バトル。最後まで走れば（負けても）成功。リタイアは再挑戦
  EQ013: { at: 'haruna', objective: 'カナタ（カルマの兄）を榛名に訪ねて計画を話し、専用バトルを最後まで走る。勝利条件なし。途中棄権は再挑戦。', drive: { kind: 'battle', mode: 'lead', rival: 'kanata', layout: 'haruna_s2_d', label: 'カナタとの専用バトル' }, reward: 100000 },
  EQ014: { at: 'haruna', milestone: '天城カナタがチームに参加した' },
  EQ015: { at: 'garage' },
  EQ016: { at: 'garage' },
  // GR86（86-GR）でノアの基準タイムを上回る
  EQ017: { at: 'circuit', drive: { kind: 'ta', layout: 'tsukuba_2000', laps: 3, car: '86-GR', target: 81.5, targetName: 'ノアの基準タイム', label: '比較テスト（GR86・3周）' }, reward: 100000, milestone: '当面の主力車両を GR86 に決めた' },
  EQ018: { at: 'garage', milestone: 'TEAM OVERTAKE を結成した' },
  // 資料を直したあと、話の前に走りを見たいという会社へのデモ走行（袖ヶ浦 2周）
  EQ019: { at: 'office', type: '営業・走行', objective: '初回の営業で指摘を受け、資料を直す。走りを見たいという会社の前で、デモ走行の2周を壁に当てずに走る。',
    drive: { kind: 'laps', layout: 'sodegaura_gp', laps: 2, label: 'スポンサーへのデモ走行（2周）', goal: { type: 'clean', text: 'デモ走行：2周とも壁に当てずに帰ってくる（速さは問わない）' } }, preUntil: 'テストでわかったことを足した。', reward: 50000,
    bridge: {
      pre: [
        '十一社目の担当者は、資料を受け取る前に言った。「一度、走るところを見せてもらえますか」',
        '袖ヶ浦の走行枠に、担当者が一人で来た。',
        '「二周だ。速さより、ちゃんと帰ってくるところを見せろ」カナタが言った。',
      ],
      post: [
        '担当者は二周とも、ピットウォールから動かなかった。降りると、丁寧に頭を下げて帰っていった。',
      ],
    } },
  EQ020: { at: 'office', milestone: '最初のスポンサー（サンライズ測器）を獲得した' },
  EQ021: { at: 'circuit', drive: { kind: 'laps', layout: 'sodegaura_gp', laps: 3, label: 'テスト走行（3周でピットへ戻る）' }, preUntil: '確認者欄に、二人の名前が並んだ。', reward: 80000 },
  EQ022: { at: 'garage', cut: 'EQ021' }, // C2：カルマの幕間
  EQ023: { at: 'circuit', merge: 'EQ024' }, // C3：EQ024 のレースの前に読む
  // 初参戦の専用レース（8台・完走が条件。順位は問わない）
  EQ024: { at: 'circuit', objective: 'TEAM OVERTAKE として最初のレースのグリッドへ向かい、初参戦の専用レースを完走して、課題を報告書にまとめる。', drive: { kind: 'race', layout: 'sodegaura_gp', laps: 3, label: '初参戦レース（8台・3周）' }, reward: 150000, milestone: 'チームとして初参戦し、完走した' },
  EQ025: { at: 'office' },
  // 第三部：ノアも出走するレースで、ノアより前でゴールする（負け・リタイアは再挑戦）。国内A取得後
  EQ026: { at: 'circuit', drive: { kind: 'race', layout: 'tsukuba_2000', laps: 3, with: 'noa', beat: 'noa', label: 'ノアと走るレース（8台・3周）' }, reward: 200000 },
  // 第三部の追加の話（src/data/story_extra.js）
  // 試験のあと、ノアの見ている前で「決めたブレーキ」の1周（ベストラップで 1'28.000 を切る。試験車と同じノーマル GR86）
  S301: { at: 'circuit', type: '会話・走行', objective: 'ライセンス試験の合間に、パドックで待っていたノアと話す。ノアの前で、決めたブレーキの1周（ベストラップ 1分28秒以内）を見せる。',
    drive: { kind: 'ta', layout: 'tsukuba_2000', laps: 3, car: '86-GR', target: 88.0, targetName: 'ノアの目安', label: '決めたブレーキで（3周・ベストラップ）', goal: { type: 'lap', max: 88.0, text: '決めたブレーキ：3周のうちベストラップ 1分28秒以内（ノアの目安）' } }, preUntil: '「なら次は決めて」', reward: 50000,
    bridge: {
      pre: [
        '「走行枠、まだ十五分残ってる。決めたブレーキで、一周だけ見せて。1分28秒を切れたら、決めたってことにしてあげる」',
        'ノアはストップウォッチを首にかけ、ピットウォールに肘をついた。',
      ],
      post: [
        'ピットに戻ると、ノアはストップウォッチを見たまま言った。',
        '「……第一ヘアピン、さっきより奥。決めたのね」',
        '「決めた」',
      ],
    } },
  // 首都高ツーリング：ノアの先導で C1 外回りを 7km。離されない・ぶつけない
  S302: { at: 'garage', drive: { kind: 'battle', mode: 'tour', rival: 'noa', layout: 'c1_outer', dist: 7000, penMax: 3, gap: 25, label: '首都高ツーリング（ノアの先導・7km）' }, preUntil: '勝ったのはこっちだ、とは言わなかった。', reward: 100000 },
  S303: { at: 'garage', milestone: '白鷺ノアがチームに参加した' },
  // 最終周チャレンジ：相手の後ろからスタートし、最終ラップで逆転して優勝する
  EQ027: { at: 'circuit', drive: { kind: 'battle', mode: 'final', rival: 'eq_final', layout: 'tsukuba_2000', laps: 1, gap: 28, label: '決勝 最終ラップ（後方から逆転）' }, preUntil: '白いGR86は、まだ後ろだった。', reward: 300000, milestone: 'チームの公式戦初優勝' },
  EQ028: { at: 'garage', milestone: '五人で記念撮影をした' },
  EQ029: { at: 'garage', cut: 'EQ028' }, // C2：記事の繰り返し
  EQ030: { at: 'circuit', drive: { kind: 'laps', layout: 'tsukuba_2000', laps: 4, consistency: true, label: '専用テスト（4周・ペースを揃える）' }, reward: 100000 },
  EQ031: { at: 'office' },
  // 面談のあと、劇場通りから山手通りのガレージまで車で帰る（街の中の短い走行。依頼と同じ仕組み）
  EQ032: { at: 'street', type: '交流・走行', objective: '面談のあと、池袋の街からガレージまで車で帰り（制限時間内・強い接触は2回まで）、ゼロへ現状を連絡して、走り始めた理由を話す。',
    drive: { kind: 'street', area: 'west', from: 'G1', to: 'Y2', goalLabel: 'ガレージ（山手通り沿い）', pace: 18, extra: 60, label: 'ガレージまで帰る（池袋の街）', goal: { type: 'hits', max: 2, text: '帰り道：考えごとをしていても、強い接触は2回まで' } }, preUntil: '考えると、誰の顔も浮かばなくなった。', reward: 30000,
    bridge: {
      pre: [
        '冷めたコーヒーを飲み干して、車に戻った。遠回りはしない。ガレージまで、まっすぐ帰る。',
      ],
      post: [
        'ガレージの前で車を停めると、スマホが震えた。',
      ],
    },
    // 走行中のひとこと（依頼のふき出しと同じ。話者はカケル）
    chat: {
      idle: ['（挑戦する姿……って、何だよ）', '（見ている人が欲しいもの、か）', '（ゼロなら、何て答えるんだろう）'],
      hit: ['……っ。考えごとしながら走るな、オレ'],
      near: ['（もうすぐガレージだ）'],
      low: ['（急がないと、シャッターが閉まる）'],
    } },
  EQ033: { at: 'garage', merge: 'EQ032' }, // C3：EQ032 の走行のあとに続けて読む
  EQ034: { at: 'office', milestone: '再面談で決意を伝えた（第一部 了）' },
};

// 単独では始めない話 → 一緒に完了する話（merge・cut）
export const EQ_SKIP = Object.fromEntries(Object.entries(EQ_SETUP).filter(([, S]) => S.merge || S.cut).map(([id, S]) => [id, S.merge || S.cut]));
// 統合・削除した話の完了の記録（第6段階 C4）：一緒に完了する話が完了していれば、同じ日時で記録する。新しく記録した id を返す
//   completeEQ のあと・セーブの読み込み（save.js の repairState）・eqState で呼ぶ。
//   以前のセーブ：その話より先へ進んでいれば、もう記録がある（何もしない）。その話の手前で止まっていたセーブは、次の話へ進む
export function fillSkippedEQ(st) {
  const L = st?.eq?.log, out = [];
  if (!L) return out;
  for (const [id, host] of Object.entries(EQ_SKIP)) if (L[host] && !L[id]) { L[id] = L[host]; out.push(id); }
  if (out.includes(st.eq.objId)) delete st.eq.objId; // 念のため（統合・削除した話に走行は無い）
  return out;
}

// 本文と走行の区切り：原稿の段落に bridge（橋渡しの本文）を差し込んだ段落の列と、走行前に読む段落の数 pre
// （preUntil が見つからなければ例外。原稿の書き換えで一文が変わったときに気づけるように）
export function eqParas(e, S = EQ_SETUP[e.id] || {}) {
  let pre = 0;
  if (S.preUntil) {
    const i = e.paras.findIndex((p) => p.includes(S.preUntil));
    if (i < 0) throw new Error(`${e.id}: preUntil「${S.preUntil}」が本文にありません`);
    pre = i + 1;
  }
  const B = S.bridge || {}, bp = B.pre || [], bq = B.post || [];
  return { paras: [...e.paras.slice(0, pre), ...bp, ...bq, ...e.paras.slice(pre)], pre: pre + bp.length };
}

// ---------------- 短い走行の課題（drive.goal。第5段階 B17） ----------------
export const GOAL_HIT_DV = 2.5; // 「強い接触」：壁に当たったときの速度の変化 [m/s]（こすった程度は数えない）
const t2 = (x) => `${Math.floor(x / 60)}分${(x % 60).toFixed(x % 1 ? 1 : 0).padStart(2, '0')}秒`;
// 走行前の説明・HUD に出す一文
export function goalText(g) {
  if (!g) return '';
  if (g.text) return g.text;
  if (g.type === 'consist') return `周回のタイム差 ${g.tol}秒以内`;
  if (g.type === 'lap') return `${g.lap ? `${g.lap}周目` : 'ベストラップ'} ${t2(g.max)}以内`;
  if (g.type === 'clean') return `${g.laps ? g.laps.map((n) => `${n}周目`).join('・') : '全部の周'}は壁に当てない`;
  if (g.type === 'hits') return `強い接触は ${g.max}回まで`;
  return '';
}
// 判定。run：{ laps：周回のタイム[秒], hits：周ごとの強い接触の回数（laps と同じ並び）, hitsTotal（街の走行） }
// 戻り値 { ok, msg（結果の一文） }
export function goalCheck(g, run) {
  if (!g) return { ok: true, msg: '' };
  const laps = run.laps || [], hits = run.hits || [];
  if (g.type === 'consist') {
    // 1周目は止まった状態からのスタートを含む（つくばの慣らしで 4.5〜5.3 秒遅い。車種と腕前によらずほぼ同じ）。
    //   startLoss を引いてから比べるので、普通に一定のペースで回れば通る（以前は1周目の加速の分で必ず失敗していた）
    const adj = laps.map((x, i) => (i === 0 ? x - (g.startLoss || 0) : x));
    const sp = adj.length > 1 ? Math.max(...adj) - Math.min(...adj) : 0;
    return { ok: adj.length > 1 && sp <= g.tol + 1e-9, msg: `周回のタイム差 ${sp.toFixed(2)}秒${g.startLoss ? `（1周目はスタートの ${g.startLoss}秒を引く）` : ''}（${g.tol}秒以内で成功）` };
  }
  if (g.type === 'lap') {
    const x = g.lap ? laps[g.lap - 1] : laps.length ? Math.min(...laps) : null;
    const ok = x != null && x <= g.max + 1e-9;
    return { ok, msg: x == null ? '計測できなかった' : `${g.lap ? `${g.lap}周目` : 'ベストラップ'} ${x.toFixed(3)}秒（${t2(g.max)}以内で成功${ok ? '' : `。あと ${(x - g.max).toFixed(2)}秒`}）` };
  }
  if (g.type === 'clean') {
    const idx = g.laps ? g.laps.map((n) => n - 1) : laps.map((_, i) => i);
    const n = idx.reduce((a, i) => a + (hits[i] || 0), 0);
    return { ok: n === 0, msg: n ? `${g.laps ? g.laps.map((k) => `${k}周目`).join('・') : '周回中'}に壁へ強く当てた（${n}回）` : '壁に当てずに走りきった' };
  }
  if (g.type === 'hits') {
    const n = run.hitsTotal || 0;
    return { ok: n <= g.max, msg: `強い接触 ${n}回（${g.max}回まで）` };
  }
  return { ok: true, msg: '' };
}
