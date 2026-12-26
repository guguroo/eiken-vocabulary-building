// 全部の絵を PC のブラウザで見わたすページを作る。
//   node vocab/tools/images/gallery.mjs   （リポジトリ直下で実行）
// 出力: image-compare/all.html。絵は image-raw/ のものをそのまま表示する。
// 作り直した絵は、image-raw/backup-redo-*/ にある前の絵と並べる。絵を作り直したら、もう一度実行する。

import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// 引用符の中のカンマと改行に対応した CSV の読み取り
function parseCsv(text) {
  const rows = [[]]; let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  if (cell || rows.at(-1).length) rows.at(-1).push(cell);
  const [head, ...body] = rows.filter((r) => r.length > 1);
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
const read = (f) => parseCsv(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const h = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ruby = (s) => h(s).replace(/\{([^|{}]+)\|([^{}]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>');

const RAW = 'image-raw';
const IMAGE = /^(w_.+)\.(png|jpe?g|webp)$/;
const imagesIn = (dir) => new Map(readdirSync(dir).filter((f) => IMAGE.test(f)).map((f) => [f.match(IMAGE)[1], `${dir}/${f}`]));
// 絵が替わったら、ブラウザが前の絵を使い回さないよう、更新時刻を付ける
const src = (file) => `../${file}?t=${Math.round(statSync(file).mtimeMs)}`;

const now = imagesIn(RAW);
const before = new Map();
for (const d of readdirSync(RAW).filter((x) => x.startsWith('backup-redo-')).sort()) {
  for (const [id, f] of imagesIn(join(RAW, d).replaceAll('\\', '/'))) before.set(id, f);
}
const scenes = existsSync('vocab/image_scenes.csv') ? new Map(read('vocab/image_scenes.csv').map((r) => [r.id, r.scene])) : new Map();
const words = read('vocab/words.csv');

let redone = 0, missing = 0;
const cards = words.map((w) => {
  const file = now.get(w.id), old = before.get(w.id);
  if (!file) missing++;
  // 控えと中身が同じなら、まだ作り直しの途中
  const state = !old ? '' : file && !readFileSync(file).equals(readFileSync(old)) ? 'done' : 'wait';
  if (state) redone++;
  return `<article data-id="${h(w.id)}" data-band="${h(w.band)}" data-redo="${state}" data-key="${h(`${w.headword} ${w.ja_meaning.replace(/\{([^|{}]+)\|([^{}]+)\}/g, '$1 $2')}`.toLowerCase())}">
${file ? `<a href="${src(file)}" target="_blank"><img loading="lazy" src="${src(file)}" alt=""></a>` : '<div class="none">絵がありません</div>'}
<h2>${h(w.headword)}</h2><p>${ruby(w.ja_meaning)}</p>
${state === 'done' ? `<p class="tag">作り直した絵</p><details><summary>前の絵</summary><img loading="lazy" src="${src(old)}" alt=""></details>` : state ? '<p class="tag wait">作り直し中（いまは前の絵）</p>' : ''}
<details><summary>絵の指示</summary><p class="scene">${h(scenes.get(w.id) || '')}</p></details>
<label><input type="checkbox"> 気になる</label></article>`;
}).join('\n');

mkdirSync('image-compare', { recursive: true });
writeFileSync('image-compare/all.html', `<!DOCTYPE html>
<html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>単語の絵 一覧</title>
<style>
body{font:16px/1.6 system-ui,sans-serif;margin:0;color:#222;background:#f3f4f6}
header{position:sticky;top:0;z-index:1;background:#fff;border-bottom:1px solid #ccc;padding:10px 20px;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center}
h1{font-size:18px;margin:0}input[type=search],select,button{font:inherit;padding:4px 10px}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px;padding:16px 20px}
article{background:#fff;border:2px solid #ddd;border-radius:10px;padding:10px}article[data-redo=done],article[data-redo=wait]{border-color:#e08a00}
article.picked{background:#fff3c4}article[hidden]{display:none}
img{display:block;width:100%;aspect-ratio:1;object-fit:contain;background:#fff}
h2{font-size:20px;margin:6px 0 0}p{margin:0}.tag{color:#a85f00;font-weight:bold}.scene{font-size:13px;color:#555}
.none{aspect-ratio:1;display:grid;place-items:center;background:#eee}rt{font-size:.6em}label{display:inline-block;margin-top:4px;cursor:pointer}
textarea{width:100%;font:inherit}
</style>
<header><h1>単語の絵 <span id="count"></span></h1>
<input type="search" id="q" placeholder="英語・日本語でさがす">
<select id="f"><option value="">すべて</option><option value="redo">作り直しの対象（${redone}）</option><option value="pick">気になる</option><option value="g3">3級</option><option value="pre2">準2級</option></select>
<button id="copy">気になる語を書き出す</button><textarea id="out" rows="2" readonly hidden></textarea></header>
<main>${cards}</main>
<script>
const KEY = 'image-picks', $ = (id) => document.getElementById(id);
const picks = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')), cards = [...document.querySelectorAll('article')];
function show() {
  const q = $('q').value.trim().toLowerCase(), f = $('f').value; let n = 0;
  for (const c of cards) {
    const ok = c.dataset.key.includes(q) && (!f || (f === 'redo' ? c.dataset.redo : f === 'pick' ? picks.has(c.dataset.id) : c.dataset.band === f));
    c.hidden = !ok; n += ok ? 1 : 0;
  }
  $('count').textContent = n + '語';
}
for (const c of cards) {
  const b = c.querySelector('input'); b.checked = picks.has(c.dataset.id); c.classList.toggle('picked', b.checked);
  b.addEventListener('change', () => {
    picks[b.checked ? 'add' : 'delete'](c.dataset.id); c.classList.toggle('picked', b.checked);
    localStorage.setItem(KEY, JSON.stringify([...picks]));
  });
}
$('q').addEventListener('input', show); $('f').addEventListener('change', show);
$('copy').addEventListener('click', () => {
  $('out').hidden = false; $('out').value = cards.filter((c) => picks.has(c.dataset.id)).map((c) => c.querySelector('h2').textContent).join(', ') || '（まだありません）'; $('out').select();
});
show();
</script></html>
`);
console.log(`image-compare/all.html に ${words.length} 語（絵が無い語 ${missing}、作り直しの対象 ${redone}）`);
