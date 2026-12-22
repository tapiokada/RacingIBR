// 戦績の数え方（第5段階：オーナー指示）
//   撃破数（defeatedCount）：一度でも倒したライバルの人数。新しいライバルの出現・レースの相手の強さ・チーム評価の「撃破」に使う。
//     再戦ばかりしても増えないので、新しいライバルは出てこない
//   勝利数（totalWins）：再戦も含むバトルの勝ちの合計。戦績の表示・勝率・中古車の入れ替わりと入荷に使う
//     st.wins（初めて倒した相手の勝ち。以前のセーブでは再戦の勝ちも入っている）＋ st.rematchWins（再戦の勝ち）
//   敗北数（st.losses）：再戦の負けも含む。勝利数と同じく再戦を含むので、表示の勝ち負けがそろう
export const defeatedCount = (st) => Object.values(st?.defeated || {}).filter((n) => n > 0).length;
export const totalWins = (st) => (st?.wins || 0) + (st?.rematchWins || 0);
