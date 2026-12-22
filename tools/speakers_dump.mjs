// 本編の台詞ごとの話者（推定＋手で指定した分）を一覧にする：node tools/speakers_dump.mjs [EQ015 ...]
// 指定は src/data/speakers.js（台詞の一部 → 話者）。* が付いた行は手で指定した話者
import { EVENT_QUESTS } from '../src/data/eventquests.js';
import { EXTRA_QUESTS } from '../src/data/story_extra.js';
import { speakersOf } from '../src/data/portraits.js';
import { eqParas } from '../src/data/eventquest_setup.js';
import * as SEASON from '../src/data/season_scenes.js';
const SEASON_EQ = [SEASON.SUZUKA_PRE, SEASON.NOA_ENTRY, SEASON.NOA_ENGINEER, SEASON.NOA_DRIVE_SCENE, ...[1, 3, null].map((pos) => SEASON.suzukaAfter({ pos, zero: false }))];
const ids = process.argv.slice(2);
for (const e of [...[...EVENT_QUESTS, ...EXTRA_QUESTS].map((e) => ({ ...e, paras: eqParas(e).paras })), ...SEASON_EQ].filter((e) => !ids.length || ids.includes(e.id))) {
  console.log(`== ${e.id} ${e.title}`);
  const s = speakersOf(e);
  e.paras.forEach((p, i) => {
    const x = s[i];
    if (/^[「『（]/.test(p)) console.log(`${x.manual ? '*' : ' '}${(x.id || '-').padEnd(7)}${x.face || ' '} ${p.slice(0, 60)}`);
    else console.log(`          ${p.slice(0, 60)}`);
  });
}
