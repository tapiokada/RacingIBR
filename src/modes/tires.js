// レーシングタイヤの交換（GS・大黒PA・T13・レースのピット）
import { PART_BY_ID } from '../data/parts.js';
import { COMPOUNDS, AMBIENT } from '../physics/racetire.js';
import { tireLife, fmtMoney } from '../save.js';

const POS = ['前左', '前右', '後左', '後右'];
export function tireLifeText(life) { return life.map((l, i) => `${POS[i]}${Math.round(l * 100)}%`).join(' '); }

// rec：ガレージの車。free：無料（ARCADE）。close(msg)：メニューを閉じる
export function tireChangeItems(game, rec, close, { free = false } = {}) {
  const p = rec && PART_BY_ID[rec.equipped?.tire];
  if (!p || !p.race) return [];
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
