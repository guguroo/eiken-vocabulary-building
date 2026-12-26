#!/usr/bin/env node
// 生成した絵（image-raw/）を、アプリ用に縮小して app/images/<id>.webp に入れる。
//
//   npm install --no-save sharp        （初回だけ）
//   node vocab/tools/images/shrink.mjs [--words w_weak,w_avoid]
//
// まわりの白い余白を切りつめて、正方形 400px の WebP にする（表示は最大200pxほど）。
// 終わったら node app/tools/build.mjs を実行する。リポジトリのルートで実行する。

import { readdirSync, mkdirSync, statSync } from 'node:fs';
import { join, parse } from 'node:path';
import sharp from 'sharp';

const IN = 'image-raw';
const OUT = 'app/images';
const SIZE = 400;
const MARGIN = 10;
const white = { r: 255, g: 255, b: 255 };

const i = process.argv.indexOf('--words');
const only = i >= 0 ? new Set((process.argv[i + 1] || '').split(',')) : null;
const files = readdirSync(IN).filter((f) => /^w_.*\.(jpg|png|webp)$/.test(f) && (!only || only.has(parse(f).name)));
if (!files.length) { console.error('対象の絵がありません'); process.exit(1); }

mkdirSync(OUT, { recursive: true });
let bytes = 0;
for (const f of files) {
  const out = join(OUT, `${parse(f).name}.webp`);
  const trimmed = await sharp(join(IN, f)).flatten({ background: white }).trim({ background: white, threshold: 20 }).toBuffer();
  await sharp(trimmed)
    .resize(SIZE - MARGIN * 2, SIZE - MARGIN * 2, { fit: 'contain', background: white })
    .extend({ top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, background: white })
    .webp({ quality: 80 })
    .toFile(out);
  bytes += statSync(out).size;
}
console.log(`${files.length} 枚を ${OUT} に入れた（合計 ${(bytes / 1e6).toFixed(1)} MB、1枚平均 ${Math.round(bytes / files.length / 1000)} KB）`);
