// 物理の版：TIME ATTACK の記録（rec.pv）とライセンス試験の自己ベスト（story.licenses.tests[id].pv）に付ける。
// これより古い（無い）記録は「旧ルール」（2：B15 車の個性とパーツの効き方の調整。3：B15 の続き＝純正タイヤの見直し・荷重感度 0.16・車ごとの足回りの形・軸ごとのタイヤ幅）。save.js と licenses.js の両方から使うので分けてある
export const PHYS_VER = 3;
export const oldRule = (r) => !!r && (r.pv || 1) < PHYS_VER;
