// TEAM OVERTAKE 本編（イベントクエスト原稿 story/TEAM_OVERTAKE_EventQuests/EQ*.md）→ src/data/eventquests.js
// 使い方：node tools/eventquest_import.mjs
// 原稿の YAML（id・順番・タイトル・種別）、「受注と目的」（場所・目的表示）、STORY_START〜STORY_END の本文（空行区切りの段落）を取り出す。
// 名前はゲームに合わせて置き換える（黒崎 → 黒碕、筑波 → つくば）。ほかは原文どおり。
import fs from 'fs';
import path from 'path';

const DIR = 'story/TEAM_OVERTAKE_EventQuests';
const OUT = 'src/data/eventquests.js';
const REPLACE = [['黒崎', '黒碕'], ['筑波', 'つくば']];
const fix = (s) => REPLACE.reduce((a, [f, t]) => a.split(f).join(t), s);

const files = fs.readdirSync(DIR).filter((f) => /^EQ\d+\.md$/.test(f)).sort();
const list = files.map((f) => {
  const src = fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\r\n/g, '\n');
  const fm = src.match(/^---\n([\s\S]*?)\n---/)[1];
  const meta = Object.fromEntries(fm.split('\n').map((l) => l.match(/^(\w+):\s*(.*)$/)).filter(Boolean).map(([, k, v]) => [k, v.replace(/^"(.*)"$/, '$1')]));
  const item = (name) => (src.match(new RegExp(`^- ${name}：(.*)$`, 'm')) || [])[1]?.trim() || '';
  const body = src.match(/<!-- STORY_START -->\n([\s\S]*?)\n<!-- STORY_END -->/)[1];
  const paras = body.split(/\n\s*\n/).map((p) => fix(p.replace(/\n/g, '').trim())).filter(Boolean);
  return {
    id: meta.id, order: +meta.order, title: fix(meta.title), type: meta.quest_type,
    place: fix(item('場所')), chapter: fix(item('原作範囲')), objective: fix(item('プレイヤーへの目的表示')), paras,
  };
}).sort((a, b) => a.order - b.order);

list.forEach((e, i) => { if (e.order !== i + 1) throw new Error(`順番が飛んでいる: ${e.id}`); });
const js = `// 自動生成（tools/eventquest_import.mjs）：TEAM OVERTAKE 第一部・本編イベントクエスト（原稿 story/TEAM_OVERTAKE_EventQuests）
// 本文は原稿どおり（黒崎→黒碕、筑波→つくば のみ置き換え）。ゲーム側の設定は src/data/eventquest_setup.js
export const EVENT_QUESTS = ${JSON.stringify(list, null, 1)};
`;
fs.writeFileSync(OUT, js);
console.log(`${list.length} quests, ${list.reduce((a, e) => a + e.paras.join('').length, 0)} chars → ${OUT}`);
