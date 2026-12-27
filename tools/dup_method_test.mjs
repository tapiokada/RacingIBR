// 同じクラスの中に同じ名前の関数が2つ無いこと（後の方が前を黙って上書きし、汽車道の路面が消えたことがある）
//   node tools/dup_method_test.mjs
import { readFileSync, readdirSync } from 'node:fs';
const files = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `src/${f}`);
let bad = 0;
for (const f of files) {
  let seen = new Map();
  readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
    if (/^(export )?(default )?class /.test(l)) seen = new Map();
    const m = /^ {2}(static )?(async )?(get |set )?(?!(?:if|for|while|switch|catch|return|function)\b)([A-Za-z_]\w*)\(.*\) \{/.exec(l);
    if (!m) return;
    const k = `${m[1] || ''}${m[3] || ''}${m[4]}`;
    if (seen.has(k)) { bad++; console.log(`FAIL ${f}：${k} が ${seen.get(k)} 行と ${i + 1} 行にある`); }
    seen.set(k, i + 1);
  });
}
console.log(bad ? `${bad} 件の失敗` : `OK 関数の重複なし（${files.length} ファイル）`); process.exitCode = bad ? 1 : 0;
