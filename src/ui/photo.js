// 記念写真（B11・#40）：チームの記録（st.awards の「記念写真「…」」・本編 EQ028「五人の記念写真」）を、1枚の絵にする
// 立ち絵（assets/portraits/。背景つき）の上半身を並べた集合写真ふうの canvas。ライセンスセンターの「記念写真」で見られ、PNG で保存できる
// 名前は架空のチーム。日付は分かるものだけ（本編の既読の日時）。フィルムカメラふうの日付の写し込み
import { el } from './ui.js';
import { CHARS, portraitSrc } from '../data/portraits.js';

export const PHOTO_W = 960, PHOTO_H = 600;
// 写真の種類：題・場所・写る人（左から）・空の色
const KINDS = {
  goal2: { place: 'ニュルブルクリンク24時間　フィニッシュ後のピットレーン', banner: 'TEAM OVERTAKE　#86 GR86 ／ ランエボ　2台そろってのゴール', cast: ['karma', 'noa', 'kakeru', 'zero', 'kanata', 'lucas'], sky: ['#f6a65a', '#5b3a6e'], tone: 'gold' },
  evo: { place: 'ニュルブルクリンク24時間　パドック', banner: 'TEAM OVERTAKE　ランエボ　完走', cast: ['kanata', 'noa', 'kakeru', 'zero', 'karma'], sky: ['#9cc6e8', '#3d5a80'], tone: 'blue' },
  five: { place: 'ガレージ（山手通り沿い）', banner: 'TEAM OVERTAKE　五人の記念写真', cast: ['kanata', 'karma', 'kakeru', 'zero', 'noa'], sky: ['#2b2f4a', '#0d0f1c'], tone: 'night' },
};
const KIND_OF = { '2台そろってのゴール': 'goal2', 'エボ完走': 'evo' };

// セーブから写真の一覧：[{ id, title, kind, date }]
export function teamPhotos(st) {
  const out = [];
  const d = st?.eq?.log?.EQ028;
  if (d) out.push({ id: 'eq028', title: '五人の記念写真', kind: 'five', date: d });
  for (const a of st?.awards || []) {
    const m = /^記念写真「(.+)」$/.exec(a);
    if (m) out.push({ id: `aw_${m[1]}`, title: m[1], kind: KIND_OF[m[1]] || 'evo', date: null });
  }
  return out;
}

const imgCache = new Map();
const loadImg = (src) => {
  if (!imgCache.has(src)) imgCache.set(src, new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }));
  return imgCache.get(src);
};

// canvas に描く（立ち絵の読み込みを待つ）。立ち絵が読めないときは名前だけの枠
export async function drawPhoto(cv, photo) {
  const K = KINDS[photo.kind] || KINDS.evo, W = PHOTO_W, H = PHOTO_H;
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const ims = await Promise.all(K.cast.map((id) => loadImg(portraitSrc(id))));
  // 白い縁（プリントの余白）と画面
  c.fillStyle = '#f4f1ea'; c.fillRect(0, 0, W, H);
  const X = 22, Y = 22, IW = W - 44, IH = H - 112;
  const sky = c.createLinearGradient(0, Y, 0, Y + IH);
  sky.addColorStop(0, K.sky[0]); sky.addColorStop(1, K.sky[1]);
  c.fillStyle = sky; c.fillRect(X, Y, IW, IH);
  // 並んだ人：上半身（頭から腰まで）を少し重ねて並べる。真ん中ほど手前（大きく）
  const n = K.cast.length, slotW = IW / n;
  const order = K.cast.map((id, i) => ({ id, i, im: ims[i], d: Math.abs(i - (n - 1) / 2) })).sort((a, b) => b.d - a.d);
  for (const p of order) {
    const C = CHARS[p.id], s = 1 - p.d * 0.06; // 端ほど少し小さく（奥）
    const w = slotW * 1.22 * s, h = IH * 0.98 * s, x = X + slotW * (p.i + 0.5) - w / 2, y = Y + IH - h;
    c.save();
    c.beginPath(); c.rect(X, Y, IW, IH); c.clip();
    if (p.im) {
      // 立ち絵の上 58%（顔〜腰）を、人物の位置（CHARS.pos）を中心に切り出す
      const sh = p.im.height * 0.58, sw = Math.min(p.im.width, sh * (w / h)), cx = p.im.width * (parseFloat(C.pos) / 100);
      const sx = Math.max(0, Math.min(p.im.width - sw, cx - sw / 2));
      // 背景を馴染ませる：左右の端を空の色へぼかす
      c.drawImage(p.im, sx, 0, sw, sh, x, y, w, h);
      const fade = c.createLinearGradient(x, 0, x + w, 0);
      fade.addColorStop(0, 'rgba(0,0,0,0.55)'); fade.addColorStop(0.18, 'rgba(0,0,0,0)'); fade.addColorStop(0.82, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,0.55)');
      c.fillStyle = fade; c.fillRect(x, y, w, h);
    } else {
      c.fillStyle = 'rgba(255,255,255,0.15)'; c.fillRect(x + 8, y + 8, w - 16, h - 16);
    }
    c.restore();
  }
  // 写真の色味（夕方の金色・昼の青・夜）とふちの暗さ
  c.save();
  c.globalCompositeOperation = 'soft-light';
  c.fillStyle = K.tone === 'gold' ? 'rgba(255,190,90,0.45)' : K.tone === 'blue' ? 'rgba(120,170,255,0.3)' : 'rgba(80,90,160,0.35)';
  c.fillRect(X, Y, IW, IH);
  c.restore();
  const vig = c.createRadialGradient(X + IW / 2, Y + IH / 2, IH * 0.35, X + IW / 2, Y + IH / 2, IW * 0.62);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,0.45)');
  c.fillStyle = vig; c.fillRect(X, Y, IW, IH);
  // 横断幕（チーム名）
  c.fillStyle = 'rgba(10,12,20,0.72)'; c.fillRect(X, Y + 14, IW, 40);
  c.fillStyle = '#ffcf3a'; c.font = 'bold 22px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(K.banner, X + IW / 2, Y + 34);
  // 名前（下の帯）
  c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(X, Y + IH - 30, IW, 30);
  c.font = 'bold 15px sans-serif'; c.fillStyle = '#fff';
  K.cast.forEach((id, i) => c.fillText(CHARS[id]?.name || id, X + slotW * (i + 0.5), Y + IH - 15));
  // 日付の写し込み（フィルムカメラふう）
  if (photo.date) {
    const d = new Date(photo.date), z = (v) => String(v).padStart(2, '0');
    c.font = 'bold 22px monospace'; c.textAlign = 'right'; c.fillStyle = '#ff8a2a'; c.shadowColor = 'rgba(255,90,0,0.8)'; c.shadowBlur = 6;
    c.fillText(`'${z(d.getFullYear() % 100)} ${z(d.getMonth() + 1)} ${z(d.getDate())}`, X + IW - 16, Y + IH - 50);
    c.shadowBlur = 0;
  }
  // 余白の手書きふうの題と場所
  c.textAlign = 'left'; c.fillStyle = '#222'; c.font = 'bold 26px serif';
  c.fillText(photo.title, X + 6, Y + IH + 34);
  c.font = '15px sans-serif'; c.fillStyle = '#555';
  c.fillText(K.place, X + 6, Y + IH + 64);
  return cv;
}

// 写真のカード（DOM）。big：大きく見せる。描き終わると canvas が入る
export function photoCard(photo, { big = false } = {}) {
  const cv = el('canvas', { class: 'photo-cv', width: PHOTO_W, height: PHOTO_H });
  const card = el('div', { class: 'photo-card' + (big ? ' big' : '') }, cv);
  card.ready = drawPhoto(cv, photo);
  return card;
}

// PNG として保存（ブラウザのダウンロード）
export function savePhoto(cv, name) {
  const a = document.createElement('a');
  a.download = `${name}.png`;
  a.href = cv.toDataURL('image/png');
  document.body.appendChild(a); a.click(); a.remove();
}
