#!/usr/bin/env node
// 生成した絵（image-raw/）を、アプリ用に縮小して app/images/<id>.webp に入れる。
//
//   npm install --no-save sharp        （初回だけ）
//   node vocab/tools/images/shrink.mjs [--words w_weak,w_avoid]
//
// どの絵を使うかは vocab/image_fit.csv（id,example,source）で決まる。
//   example … 絵に合う例文（1か2）。0 はどちらの例文にも合わないので、アプリに入れない
//   source  … image-raw/ の別の絵を使うときの名前（拡張子なし）
// 表に無い語は、1つ目の例文に image-raw/<id> の絵を使う。
// まわりの白い余白を切りつめて、正方形 400px の WebP にする（表示は最大200pxほど）。
// 終わったら node app/tools/build.mjs を実行する。リポジトリのルートで実行する。

import { existsSync, readdirSync, readFileSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join, parse } from 'node:path';
import sharp from 'sharp';

const IN = 'image-raw';
const OUT = 'app/images';
const SIZE = 400;
const MARGIN = 10;
const white = { r: 255, g: 255, b: 255 };

const i = process.argv.indexOf('--words');
const only = i >= 0 ? new Set((process.argv[i + 1] || '').split(',')) : null;
const fit = new Map(readFileSync('vocab/image_fit.csv', 'utf8').split(/\r?\n/).slice(1).filter(Boolean)
  .map((l) => { const [id, example, source] = l.split(','); return [id, { example, source }]; }));
const find = (name) => ['jpg', 'png', 'webp'].map((x) => `${name}.${x}`).find((f) => existsSync(join(IN, f)));
const files = [];   // [語の id, image-raw/ の中のファイル]
for (const id of new Set(readdirSync(IN).filter((f) => /^w_.*\.(jpg|png|webp)$/.test(f)).map((f) => parse(f).name))) {
  if (only && !only.has(id)) continue;
  const { example, source } = fit.get(id) || {};
  if (example === '0') { rmSync(join(OUT, `${id}.webp`), { force: true }); continue; }
  const f = find(source || id);
  if (!f) { console.error(`${id} の絵がありません（${source}）`); process.exit(1); }
  files.push([id, f]);
}
if (!files.length) { console.error('対象の絵がありません'); process.exit(1); }

mkdirSync(OUT, { recursive: true });
let bytes = 0;
for (const [id, f] of files) {
  const out = join(OUT, `${id}.webp`);
  const trimmed = await sharp(join(IN, f)).flatten({ background: white }).trim({ background: white, threshold: 20 }).toBuffer();
  await sharp(trimmed)
    .resize(SIZE - MARGIN * 2, SIZE - MARGIN * 2, { fit: 'contain', background: white })
    .extend({ top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, background: white })
    .webp({ quality: 80 })
    .toFile(out);
  bytes += statSync(out).size;
}
console.log(`${files.length} 枚を ${OUT} に入れた（合計 ${(bytes / 1e6).toFixed(1)} MB、1枚平均 ${Math.round(bytes / files.length / 1000)} KB）`);
