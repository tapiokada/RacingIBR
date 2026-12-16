// 本編の会話シーンの立ち絵（assets/portraits/）：誰が話しているかを本文から推定する
// 本文は小説の形（台詞に話者名が無い）なので、次の手がかりの順に決める
//  1. 台詞の後ろに続く地の文（」とカルマが言った）・直前の地の文の話す動作（彼女は聞いた／オレは答えた）
//  2. 台詞が続くときは、カケルと相手が交互に話す
//  3. 地の文のあとの最初の台詞は、直前に名前の出た相手（その話に名前が無ければ、目的・題名に出る人物）
// 表情：笑う・楽しそう → b（笑顔）。キャラごとの a は 真剣・叫ぶ・話す 顔（下の FACE）

import { SPEAKERS } from './speakers.js';

export const CHARS = {
  kakeru: { name: '黒崎カケル', female: false, pos: '31%', faces: { serious: 'a', smile: 'b' } },
  zero: { name: '不知火ゼロ', female: true, pos: '38%', faces: { serious: 'a', smile: 'b' } },
  karma: { name: '天城カルマ', female: true, pos: '39%', faces: { smile: 'a', excited: 'a', serious: 'b' } },
  noa: { name: '白鷺ノア', female: true, pos: '37%', faces: { excited: 'a', serious: 'a', smile: 'b' } },
  kanata: { name: '天城カナタ', female: false, pos: '42%', faces: { serious: 'a', excited: 'a', smile: 'b' } },
  // ドイツの協力者（父が「あのBMW」を走らせていた）。表情のカットインは1枚（a）
  lucas: { name: 'ルーカス', female: false, pos: '80%', faces: { serious: 'a', excited: 'a', smile: 'a' } },
};
export const portraitSrc = (id, face) => `assets/portraits/${id}${face ? `_${face}` : ''}.webp`;

// 名前の書き方 → id（「天城」だけはカルマ・カナタのどちらか分からないので使わない）
const NAMES = [['カケル', 'kakeru'], ['黒崎', 'kakeru'], ['ゼロ', 'zero'], ['不知火', 'zero'], ['カルマ', 'karma'], ['ノア', 'noa'], ['白鷺', 'noa'], ['カナタ', 'kanata'], ['ルーカス', 'lucas']];
const SAY = /(言っ|言う|聞い|聞く|答え|訊|尋ね|続け|呟|つぶや|笑っ|笑う|口を開|声を|叫|返し|返す|告げ|促|振り向|頷|うなず|首を)/;
const MALE = /俺|オレ|お前|だろ|のか[。」？]|そうだな|だぜ|ぞ[。」！]|じゃねえ|ねえよ|なんだよ|何だよ/;
const FEMALE = /あなた|のよ|わよ|わね|かしら|のね|わ[。」！]|あたし|ましょう|でしょ[。」？]|よね[。」？]|[^いうたっ]よ[。」]/;
const isLine = (p) => /^[「『（]/.test(p); // （）は心の声

// 地の文の一人称 → 語り手（話ごとに多いほう。オレ＝カケル、あたし＝ゼロ、私＝カルマ）
const SELF = [['オレ', 'kakeru'], ['あたし', 'zero'], ['私', 'karma']];

// 段落に出てくる人物（出てきた順）。一人称 → その人、彼女・彼 → 直近のその性別の人物
function mentions(p, recent) {
  const hits = [];
  for (const [n, id] of [...NAMES, ...SELF]) { let i = p.indexOf(n); while (i >= 0) { hits.push([i, id]); i = p.indexOf(n, i + n.length); } }
  for (const m of p.matchAll(/彼女/g)) { const f = recent.find((id) => CHARS[id].female); if (f) hits.push([m.index, f]); }
  for (const m of p.matchAll(/彼(?!女|ら)/g)) { const f = recent.find((id) => !CHARS[id].female); if (f) hits.push([m.index, f]); }
  hits.sort((a, b) => a[0] - b[0]);
  return hits.map((h) => h[1]);
}

function moodOf(text) {
  if (/笑|楽し|嬉し|うれし|ふふ|あはは|にや|ニヤ|微笑/.test(text)) return 'smile';
  if (/！|!|叫|怒/.test(text)) return 'excited';
  if (/黙|睨|にら|真剣|低い声|静かに|まっすぐ|唇を|息を/.test(text)) return 'serious';
  return null;
}

// eq.paras（本文全体）→ 段落ごとの { id, face, line }。分からない話者（名前の無い人）は id: null（立ち絵なし）
const cache = new WeakMap();
export function speakersOf(eq) {
  if (cache.has(eq)) return cache.get(eq);
  const paras = eq.paras || [];
  const narr = paras.filter((p) => !isLine(p)).join('');
  let self = 'kakeru', most = 0;
  for (const [n, id] of SELF) { const c = narr.split(n).length - 1; if (c > most) { most = c; self = id; } }
  // 最初の相手：目的・題名に名前の出る人物（語り手以外）
  // カケル以外が語り手の話（ゼロ・カルマの視点）では、相手は基本カケル（彼＝カケル）
  let partner = mentions(`${eq.objective || ''}${eq.title || ''}`, []).find((id) => id !== self) || (self !== 'kakeru' ? 'kakeru' : null);
  let recent = partner ? [partner] : [];
  if (self !== 'kakeru' && !recent.includes('kakeru')) recent.push('kakeru');
  const touch = (id) => { recent = [id, ...recent.filter((x) => x !== id)]; };
  const out = [];
  let last = null, prevLine = false;
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i];
    // スマホのメッセージ〈……〉：手で指定した送り主（data/speakers.js）がいれば、その人の立ち絵（地の文の流れは変えない）
    const msg = /^〈/.test(p) && (SPEAKERS[eq.id] || []).find(([k]) => p.includes(k));
    if (msg && msg[1]) {
      const [mid, mface] = msg[1].split(':');
      out.push({ id: mid, face: mface && mface !== '-' ? mface : null, line: true, manual: true });
      continue;
    }
    if (!isLine(p)) {
      const ms = mentions(p, recent);
      for (const id of ms) touch(id);
      const other = ms.filter((id) => id !== self);
      if (other.length) partner = other[other.length - 1];
      out.push({ id: last, face: null, line: false });
      prevLine = false;
      continue;
    }
    const close = p.lastIndexOf('」');
    const first = p.indexOf('」');
    const said = (p.match(/[「『][^」』]*[」』]?/g) || [p]).join(''); // 台詞の部分だけ（間の地の文を除く）
    const body = said.replace(/[」』]$/, '');
    const tail = first >= 0 ? p.slice(first + 1).split('「')[0] : ''; // 「……」とカルマが言った。「……」
    const before = i > 0 && !isLine(paras[i - 1]) ? paras[i - 1] : '';
    const after = i + 1 < paras.length && !isLine(paras[i + 1]) ? paras[i + 1] : '';
    // 台詞の中で呼ばれている人（その人は話者ではない）
    const called = new Set(NAMES.filter(([n]) => body.includes(n)).map(([, id]) => id));
    // 手で指定した話者（data/speakers.js）
    const man = (SPEAKERS[eq.id] || []).find(([k]) => p.includes(k));
    if (man) {
      const [mid, mface] = man[1] ? man[1].split(':') : [null];
      const mood = moodOf(body) || moodOf(tail) || (after ? moodOf(after.slice(0, 20)) : null);
      const f = mface ? (mface === '-' ? null : mface) : mid && mood ? CHARS[mid].faces[mood] || null : null;
      if (mid && mid !== self) partner = mid;
      if (mid) touch(mid);
      out.push({ id: mid, face: f, line: true, manual: true });
      last = mid; prevLine = true;
      continue;
    }
    let id;
    // 0. 名乗り（「白鷺ノア。今度、走りましょう」）
    const intro = NAMES.find(([n]) => new RegExp(`^[「『][^。」]{0,4}${n}。`).test(body));
    if (intro) { id = intro[1]; called.delete(id); }
    // 1. 台詞の後ろの地の文（同じ段落）
    if (id === undefined && tail) { const ms = mentions(tail, recent); if (ms.length) id = ms[0]; }
    // 2. 直前の地の文：最後に出た人物が話す動作をしている
    if (id === undefined && before && SAY.test(before.slice(-30))) { const ms = mentions(before, recent); if (ms.length) id = ms[ms.length - 1]; }
    // 3. 直後の地の文の冒頭（「……」 彼女は笑った。）
    if (id === undefined && after && SAY.test(after.slice(0, 24))) { const ms = mentions(after.slice(0, 16), recent); if (ms.length) id = ms[0]; }
    // 4. 台詞が続く：語り手と相手が交互
    if (id === undefined && prevLine) id = last === self ? partner : self;
    // 5. 地の文のあと：相手（いなければ語り手）
    if (id === undefined) id = partner || self;
    // 呼ばれている人が話者になったら、もう一方へ（どちらも違えば不明）
    if (id && called.has(id)) { const alt = id === self ? partner : self; id = alt && !called.has(alt) ? alt : null; }
    // 話し方（男：俺・お前・だろ…、女：のよ・わね・かしら…）が合わなければ、合う人へ
    const g = MALE.test(said) ? false : FEMALE.test(said) ? true : null;
    if (g !== null && !intro && (!id || CHARS[id].female !== g)) {
      const alt = [self, partner, ...recent].find((x) => x && CHARS[x].female === g && !called.has(x));
      if (alt) id = alt;
    }
    if (id && id !== self) partner = id;
    if (id) touch(id);
    const mood = moodOf(body) || moodOf(tail) || (after ? moodOf(after.slice(0, 20)) : null);
    out.push({ id, face: id && mood ? CHARS[id].faces[mood] || null : null, line: true });
    last = id; prevLine = true;
  }
  cache.set(eq, out);
  return out;
}
