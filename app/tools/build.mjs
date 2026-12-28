#!/usr/bin/env node
// アプリ用の語彙 JSON を作り、Service Worker のキャッシュ名を中身に合わせて更新する。
//
//   node app/tools/build.mjs          レビュー済みの語だけ（本番）
//   node app/tools/build.mjs --all    未レビューの下書きも含める（試作・確認用）
//
// 語彙のチェックでエラーがあれば止まる。リポジトリのルートで実行する。

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, parse, relative } from 'node:path';

const all = process.argv.includes('--all');
if (!existsSync('app/data')) mkdirSync('app/data');
const args = ['vocab/tools/check_words.mjs', 'vocab/words.csv', '--json', 'app/data/words.json'];
if (all) args.push('--all');
try {
  const out = execFileSync(process.execPath, args, { encoding: 'utf8' });
  console.log(out.split('\n').filter((l) => !l.startsWith('警告')).join('\n').trim());
} catch (e) {
  console.error(e.stdout || e.message);
  console.error('語彙のチェックでエラーがあったので止めました');
  process.exit(1);
}

// 音声と絵の一覧。アプリはこれを見て、あるファイルだけ使う（無い語は絵なし・端末の読み上げ）
const audioDir = 'app/audio';
const imageDir = 'app/images';
for (const d of [audioDir, imageDir]) if (!existsSync(d)) mkdirSync(d);
const audio = readdirSync(audioDir).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)).sort();
// 音声は「キー: 中身のハッシュ」。端末は音声をずっとキャッシュするので、差しかえを版で見分ける
const audioVer = (k) => createHash('sha256').update(readFileSync(join(audioDir, `${k}.mp3`))).digest('hex').slice(0, 8);
// BGM は「曲名: 中身のハッシュと、1周の長さ（秒）」。曲は tools/bgm.py で作る
const laps = JSON.parse(readFileSync('app/bgm/tracks.json', 'utf8'));
const bgm = Object.fromEntries(Object.entries(laps).map(([k, lap]) => [k, { v: createHash('sha256').update(readFileSync(`app/bgm/${k}.mp3`)).digest('hex').slice(0, 8), lap }]));
writeFileSync(join(audioDir, 'index.json'), JSON.stringify({ files: Object.fromEntries(audio.map((k) => [k, audioVer(k)])), bgm }));
// 絵は「ファイル名: 中身のハッシュ」。ex2 は、絵が2つ目の例文に合う語（vocab/image_fit.csv）
const images = readdirSync(imageDir).filter((f) => /\.(webp|png|svg)$/.test(f)).sort();
const ex2 = readFileSync('vocab/image_fit.csv', 'utf8').split(/\r?\n/).slice(1).map((l) => l.split(','))
  .filter(([id, example]) => example === '2' && images.some((f) => parse(f).name === id)).map(([id]) => id);
const imageVer = (f) => createHash('sha256').update(readFileSync(join(imageDir, f))).digest('hex').slice(0, 8);
writeFileSync(join(imageDir, 'index.json'), JSON.stringify({ files: Object.fromEntries(images.map((f) => [f, imageVer(f)])), ex2 }));
console.log(`音声 ${audio.length} 件、絵 ${images.length} 件を index.json に書いた`);

// キャッシュ名＝アプリのファイルの中身のハッシュ。中身が変わったときだけ端末側で更新が入る
function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const files = walk('app').filter((p) => !p.includes('tools') && !p.endsWith('sw.js') && !p.endsWith('.md')).sort();
const h = createHash('sha256');
for (const f of files) h.update(relative('app', f)).update(readFileSync(f));
const version = h.digest('hex').slice(0, 10);
// 音声と絵は数が多いので先読みに入れない（別のキャッシュに入れる）
const isImage = (f) => !relative(imageDir, f).startsWith('..') && !f.endsWith('index.json');
const precache = files.filter((f) => !f.endsWith('.mp3') && !isImage(f)).map((f) => './' + relative('app', f).replace(/\\/g, '/'));
let sw = readFileSync('app/sw.js', 'utf8');
sw = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
sw = sw.replace(/const FILES = \[[\s\S]*?\];/, `const FILES = [\n  './',\n${precache.map((f) => `  '${f}',`).join('\n')}\n];`);
writeFileSync('app/sw.js', sw);
console.log(`sw.js の VERSION を ${version}、先読みを ${precache.length + 1} 件にした`);
