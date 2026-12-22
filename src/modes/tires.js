// レーシングタイヤの交換（GS・大黒PA・T13・レースのピット）。耐久で減ったストリートタイヤの交換も
import { PART_BY_ID } from '../data/parts.js';
import { COMPOUNDS, AMBIENT } from '../physics/racetire.js';
import { tireLife, fmtMoney } from '../save.js';

const POS = ['前左', '前右', '後左', '後右'];
export function tireLifeText(life) { return life.map((l, i) => `${POS[i]}${Math.round(l * 100)}%`).join(' '); }

// rec：ガレージの車。free：無料（ARCADE）。close(msg)：メニューを閉じる
// ストリートタイヤ：耐久レースで減った分（rec.tireLife に残る。第5段階 B9）があるときだけ、同じ銘柄の新品に（ピットと同じ半額）
export function tireChangeItems(game, rec, close, { free = false } = {}) {
  const p = rec && PART_BY_ID[rec.equipped?.tire];
  if (!p) return [];
  if (!p.race) {
    const life = rec.tireLife?.[p.id], st = game.story;
    if (!Array.isArray(life) || life.every((l) => l > 0.995)) return [];
    const cost = free || !st ? 0 : Math.round((p.price || 0) / 2 / 1000) * 1000;
    return [{
      label: `タイヤ交換：${p.name}（新品）`,
      sub: `耐久レースで減った分　残り ${tireLifeText(life)}　${cost ? fmtMoney(cost) : '無料'}`,
      action: () => {
        if (cost && st.money < cost) { close('所持金が足りません'); return; }
        if (cost) st.money -= cost;
        life.fill(1);
        game.audio.beep(900, 0.08, 0.1);
        close(`${p.name}の新品に交換しました${cost ? `（${fmtMoney(cost)}）` : ''}`);
      },
    }];
  }
  const life = tireLife(rec, p.id), st = game.story;
  const cost = free || !st ? 0 : p.setPrice;
  const fresh = life.every((l) => l > 0.995);
  return [{
    label: `タイヤ交換：${p.name}（新品）`,
    sub: fresh ? '新品です' : `残り ${tireLifeText(life)}　${cost ? fmtMoney(cost) : '無料'}`,
    disabled: fresh,
    action: () => {
      if (cost && st.money < cost) { close('所持金が足りません'); return; }
      if (cost) st.money -= cost;
      life.fill(1); // 走行中の車が同じ配列を見ている
      const rt = game.mode?.session?.player?.car?.rt;
      if (rt && rt.life === life) rt.T.fill(AMBIENT); // 新品は冷えている
      game.audio.beep(900, 0.08, 0.1);
      close(`${COMPOUNDS[p.race].name}の新品タイヤに交換しました${cost ? `（${fmtMoney(cost)}）` : ''}`);
    },
  }];
}
