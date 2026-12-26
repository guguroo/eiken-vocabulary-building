#!/usr/bin/env node
// 単語イラストの画風くらべ用の見本を作る（Google Nano Banana 3）。
//
//   node vocab/tools/images/compare.mjs [--words w_carrot,w_bake] [--styles a,b,c] [--force]
//
// キーはリポジトリのルートの .env の GEMINI_API_KEY から読む（.gitignore 済みでコミットされない）。
// 出力は image-compare/（.gitignore 済み）。image-compare/index.html をブラウザで開いて見くらべる。
// 作成済みの絵は飛ばすので、途中で止まっても同じコマンドで続きから作れる（--force で作り直し）。
// リポジトリのルートで実行する。

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// .env を読む（KEY=VALUE の行だけ。# で始まる行と空行は飛ばす）
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const v = m[2].replace(/^(["'])(.*)\1$/, '$2');
    if (v && process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

const MODEL = 'gemini-nano-banana-3';
const USD_PER_IMAGE = 0.0336; // 2026-12 時点の 1K 画像 1 枚の単価
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const OUT = 'image-compare';

// 具体語（物・動作・ようす）と抽象語をまぜて、画風と「意味が伝わるか」を同時に見る
const WORDS = {
  w_carrot: { en: 'carrot', ja: 'にんじん', scene: 'one fresh orange carrot with green leaves' },
  w_bake: { en: 'bake', ja: '焼く', scene: 'a child wearing oven mitts taking a freshly baked cake out of an oven, with an adult beside them' },
  w_weak: { en: 'weak', ja: '弱い', scene: 'a small child with thin arms straining with all their might to lift a heavy dumbbell that does not move at all, with sweat drops flying' },
  w_avoid: { en: 'avoid', ja: 'さける', scene: 'a cat stepping carefully around a puddle, taking a curved path so that its paws stay dry, with no paw prints anywhere' },
  w_recommend: { en: 'recommend', ja: 'すすめる', scene: 'a child in a library happily holding out a favorite book to a friend, who looks interested' },
  w_decide: { en: 'decide', ja: '決める', scene: 'a child at a fork in a path who has made up their mind, pointing confidently and stepping onto one of the two paths' },
  w_relationship: { en: 'relationship', ja: '関係、つながり', scene: 'a teacher and a student standing a little apart, smiling and waving at each other, connected by a curved dotted line with one heart in the middle of it' },
  w_probably: { en: 'probably', ja: 'たぶん', scene: 'a child looking up at dark rain clouds, not raining yet, and taking an umbrella just in case' },
};
const STYLES = {
  a: { label: 'A くっきり線画', prompt: 'Flat cartoon illustration with bold, even dark outlines, simple rounded shapes and bright solid colors.' },
  b: { label: 'B 水彩の絵本', prompt: 'Gentle watercolor picture-book illustration with soft edges, visible paper texture and warm colors.' },
  c: { label: 'C ねんど風3D', prompt: 'Soft 3D clay-model illustration with rounded handmade shapes, matte surfaces and gentle studio light.' },
  d: { label: 'D くっきり線画・2.5等身', prompt: "Flat cartoon illustration in the style of a children's manga or TV anime, with bold, even dark outlines, simple rounded shapes and bright solid colors. Every person has cute chibi proportions, about 2.5 heads tall: a large round head, big expressive eyes, a small body and short limbs. Adults use the same proportions, only slightly taller than children." },
  e: { label: 'E ねんど風3D・白背景・2.5等身', prompt: "Soft 3D clay-model illustration with rounded handmade shapes and matte surfaces, in the style of a children's TV animation. Every person has cute chibi proportions, about 2.5 heads tall: a large round head, big expressive eyes, a small body and short limbs. Adults use the same proportions, only slightly taller than children. The subject is cut out on a pure white (#FFFFFF) background that fills the whole frame edge to edge: no floor, no wall, no horizon, no gradient, no gray tint, no vignette and no cast shadow." },
};
const COMMON = [
  'It must be easy to understand at thumbnail size: one clear idea, large subject, centered, few details.',
  'Plain white background with only the props the scene needs.',
  'Absolutely no text, letters, numbers, speech bubbles, logos or watermarks.',
  'Any people are modestly dressed, ordinary original characters. Do not imitate any existing character, brand or artist.',
].join(' ');

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const pick = (name, table) => {
  const keys = opt(name) ? opt(name).split(',') : Object.keys(table);
  const bad = keys.filter((k) => !table[k]);
  if (bad.length) { console.error(`${name} に無い値です: ${bad.join(', ')}（使えるのは ${Object.keys(table).join(', ')}）`); process.exit(1); }
  return keys;
};
const words = pick('--words', WORDS);
const styles = pick('--styles', STYLES);
const force = argv.includes('--force');

const key = process.env.GEMINI_API_KEY;
if (!key) { console.error('.env に GEMINI_API_KEY がありません（書き方は .env.example）'); process.exit(1); }
const base = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1';

// 絵の本体 { mimeType, data } を返す
async function generate(prompt) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${base}/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: { aspectRatio: '1:1', imageSize: '1K' },
        },
      }),
    });
    const body = await res.json().catch(() => null);
    if (res.ok) {
      const c = body?.candidates?.[0];
      const image = (c?.content?.parts || []).find((p) => p.inlineData && !p.thought)?.inlineData;
      if (image) return image;
      throw new Error(`絵が返りませんでした（${body?.promptFeedback?.blockReason || c?.finishReason || '理由不明'}）`);
    }
    if (!(res.status === 429 || res.status >= 500) || attempt >= 4) {
      const e = new Error(`HTTP ${res.status} ${body?.error?.status || ''} ${body?.error?.message || ''}`.trim());
      // 400 は API キーの誤りでも返る。どの絵でも同じ結果になるものは続けない
      e.fatal = [400, 401, 403, 404, 429].includes(res.status);
      throw e;
    }
    await new Promise((r) => setTimeout(r, 2 ** attempt * 2000));
  }
}

const saved = (w, s) => Object.values(EXT).map((x) => `${w}_${s}.${x}`).find((f) => existsSync(join(OUT, f)));

mkdirSync(OUT, { recursive: true });
let made = 0; let failed = 0;
outer: for (const w of words) {
  for (const s of styles) {
    const name = `${w}_${s}`;
    const old = saved(w, s);
    if (old && !force) { console.log(`済み ${old}`); continue; }
    try {
      const image = await generate(`${STYLES[s].prompt} Scene: ${WORDS[w].scene}. ${COMMON}`);
      const ext = EXT[image.mimeType];
      if (!ext) throw new Error(`知らない画像形式です: ${image.mimeType}`);
      writeFileSync(join(OUT, `${name}.${ext}`), Buffer.from(image.data, 'base64'));
      made++;
      console.log(`作成 ${name}.${ext}`);
    } catch (e) {
      failed++;
      console.error(`失敗 ${name}: ${e.message}`);
      if (e.fatal) { console.error('続けても同じエラーになるので止めます'); break outer; }
    }
  }
}

// 見くらべページ。作成済みの絵をすべて並べる（150px はアプリの表示サイズ）
const cell = (w, s) => (saved(w, s) ? `<img src="${saved(w, s)}" alt="">` : '—');
writeFileSync(join(OUT, 'index.html'), `<!doctype html><html lang="ja"><meta charset="utf-8"><title>画風くらべ</title>
<style>body{font-family:sans-serif;margin:24px}td,th{padding:8px;border:1px solid #ccc;text-align:center}img{width:150px;height:150px;object-fit:contain;cursor:zoom-in}img.big{width:600px;height:600px}</style>
<h1>画風くらべ</h1><p>150px はアプリでの表示サイズ。絵をクリックすると拡大します。</p>
<table><tr><th></th>${Object.values(STYLES).map((s) => `<th>${s.label}</th>`).join('')}</tr>
${Object.entries(WORDS).map(([w, x]) => `<tr><th>${x.en}<br>${x.ja}</th>${Object.keys(STYLES).map((s) => `<td>${cell(w, s)}</td>`).join('')}</tr>`).join('\n')}
</table><script>document.addEventListener('click',(e)=>{if(e.target.tagName==='IMG')e.target.classList.toggle('big')})</script></html>
`);
console.log(`見くらべページ: ${join(OUT, 'index.html')}　作成 ${made} 枚、料金の目安 約 $${(made * USD_PER_IMAGE).toFixed(2)}（入力分は別）　失敗 ${failed} 件`);
if (failed) process.exitCode = 1;
