#!/usr/bin/env node
// 単語イラストを生成する（Google Nano Banana 3、画風は「くっきり線画・2.5等身」）。
//
//   node vocab/tools/images/generate.mjs now --words w_weak,w_avoid [--force]   すぐ作る（通常料金）
//   node vocab/tools/images/generate.mjs submit [--words ...] [--force]          まとめて注文（バッチ、半額、最長24時間ほど）
//   node vocab/tools/images/generate.mjs fetch                                   注文のでき具合を見て、できていれば保存する
//
// 場面の指示は vocab/image_scenes.csv（id,scene）。--words を省くと、まだ絵のない語すべてが対象。
// キーはリポジトリのルートの .env の GEMINI_API_KEY。出力は image-raw/<id>.jpg など（.gitignore 済み）。
// 注文の控えは image-raw/batch.json。取り込みがすむまで次の注文は出せない（二重の課金を防ぐため）。
// リポジトリのルートで実行する。

import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';

if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const v = m[2].replace(/^(["'])(.*)\1$/, '$2');
    if (v && process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

const MODEL = 'gemini-nano-banana-3';
const USD = { now: 0.0336, batch: 0.0168 }; // 2026-12 時点の 1K 画像 1 枚の単価
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const OUT = 'image-raw';
const JOB = join(OUT, 'batch.json');

const STYLE = "Flat cartoon illustration in the style of a children's manga or TV anime, with bold, even dark outlines, simple rounded shapes and bright solid colors. Every person has cute chibi proportions, about 2.5 heads tall: a large round head, big expressive eyes, a small body and short limbs. Adults use the same proportions, only slightly taller than children.";
const COMMON = [
  'It must be easy to understand at thumbnail size: one clear idea, large subject, centered, few details.',
  'Plain white background with only the props the scene needs.',
  'Absolutely no text, letters, numbers, speech bubbles, logos or watermarks, except a symbol, number, formula or bubble the scene explicitly asks for.',
  'Children look about 8 to 11 years old, like elementary school pupils, not toddlers, unless the scene says otherwise.',
  'Any people are modestly dressed, ordinary original characters. Do not imitate any existing character, brand or artist.',
  'Any map, country shape, flag or public building is invented and does not resemble a real one, unless the scene names it.',
].join(' ');

const die = (msg) => { console.error(msg); process.exit(1); };
const [mode, ...argv] = process.argv.slice(2);
if (!['now', 'submit', 'fetch'].includes(mode)) die('使い方: generate.mjs now|submit|fetch [--words id,id] [--force]');
const key = process.env.GEMINI_API_KEY;
if (!key) die('.env に GEMINI_API_KEY がありません（書き方は .env.example）');
const host = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';

const scenes = new Map(readFileSync('vocab/image_scenes.csv', 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).slice(1).filter(Boolean).map((l) => {
  const i = l.indexOf(',');
  return [l.slice(0, i), l.slice(i + 1).replace(/^"(.*)"$/, '$1').replace(/""/g, '"')];
}));
// ことだまと主人公の絵。画風までふくむ全文を id ごとに書く。--words で指定したときだけ作る。
// { ref, prompt } と書いた絵は、image-raw/ にある ref の絵を手本として添える（同じことだまの別の段階など）
const ART = 'vocab/art_prompts.json';
const art = new Map(existsSync(ART) ? Object.entries(JSON.parse(readFileSync(ART, 'utf8'))) : []);
const existing = (id) => Object.values(EXT).map((x) => join(OUT, `${id}.${x}`)).find((f) => existsSync(f));

function targets() {
  const i = argv.indexOf('--words');
  const ids = i >= 0 ? (argv[i + 1] || '').split(',').filter(Boolean) : [...scenes.keys()];
  if (!ids.length) die('--words に語の id を指定してください');
  const bad = ids.filter((id) => !scenes.has(id) && !art.has(id));
  if (bad.length) die(`image_scenes.csv にも art_prompts.json にも無い id です: ${bad.join(', ')}`);
  return argv.includes('--force') ? ids : ids.filter((id) => !existing(id));
}

function parts(id) {
  const a = art.get(id);
  if (!a) return [{ text: `${STYLE} Scene: ${scenes.get(id)}. ${COMMON}` }];
  if (typeof a === 'string') return [{ text: a }];
  const file = existing(a.ref);
  if (!file) die(`${id} の手本 ${a.ref} がまだありません。先に ${a.ref} を作ってください`);
  const mimeType = Object.keys(EXT).find((m) => file.endsWith(`.${EXT[m]}`));
  return [{ inlineData: { mimeType, data: readFileSync(file).toString('base64') } }, { text: a.prompt }];
}
const request = (id) => ({
  contents: [{ role: 'user', parts: parts(id) }],
  generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '1:1', imageSize: '1K' } },
});

async function api(url, init = {}) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { ...init, headers: { 'x-goog-api-key': key, ...init.headers } });
    if (res.ok) return res;
    const err = (await res.json().catch(() => null))?.error;
    // 注文（POST）は、届いたか分からないまま送り直すと二重になるので、やり直すのは 429 だけ
    const retry = res.status === 429 || (res.status >= 500 && !init.once);
    if (!retry || attempt >= 4) {
      const e = new Error(`HTTP ${res.status} ${err?.status || ''} ${err?.message || ''}`.trim());
      e.status = res.status;
      throw e;
    }
    await new Promise((r) => setTimeout(r, 2 ** attempt * 2000));
  }
}
const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// 応答から絵を取り出して保存する。作り直しで形式が変わったら、前の絵は消す
function save(id, response) {
  const c = response?.candidates?.[0];
  const image = (c?.content?.parts || []).find((p) => p.inlineData && !p.thought)?.inlineData;
  if (!image) throw new Error(`絵が返りませんでした（${response?.promptFeedback?.blockReason || c?.finishReason || '理由不明'}）`);
  const ext = EXT[image.mimeType];
  if (!ext) throw new Error(`知らない画像形式です: ${image.mimeType}`);
  const file = join(OUT, `${id}.${ext}`);
  const old = existing(id);
  writeFileSync(file, Buffer.from(image.data, 'base64'));
  if (old && old !== file) rmSync(old);
}

function summary(made, failed, price) {
  console.log(`保存 ${made} 枚、料金の目安 約 $${(made * price).toFixed(2)}（入力分は別）、失敗 ${failed.length} 件${failed.length ? `: ${failed.join(', ')}` : ''}`);
  if (failed.length) process.exitCode = 1;
}

mkdirSync(OUT, { recursive: true });

if (mode === 'now') {
  const failed = []; let made = 0;
  for (const id of targets()) {
    try {
      save(id, await (await api(`${host}/v1/models/${MODEL}:generateContent`, json(request(id)))).json());
      made++;
      console.log(`作成 ${id}`);
    } catch (e) {
      failed.push(id);
      console.error(`失敗 ${id}: ${e.message}`);
      if ([400, 401, 403, 404, 429].includes(e.status)) { console.error('続けても同じエラーになるので止めます'); break; }
    }
  }
  summary(made, failed, USD.now);
}

if (mode === 'submit') {
  if (existsSync(JOB)) die(`前の注文が残っています（${JOB}）。先に fetch で取り込んでください`);
  const ids = targets();
  if (!ids.length) die('作る絵がありません（全部そろっています）');
  const body = Buffer.from(ids.map((id) => JSON.stringify({ key: id, request: request(id) })).join('\n') + '\n');
  const start = await api(`${host}/upload/v1beta/files`, {
    ...json({ file: { display_name: 'word-images' } }),
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(body.length),
      'X-Goog-Upload-Header-Content-Type': 'application/jsonl',
    },
  });
  const up = await api(start.headers.get('x-goog-upload-url'), {
    method: 'POST', body, headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
  });
  const { file } = await up.json();
  const job = await (await api(`${host}/v1beta/models/${MODEL}:batchGenerateContent`, {
    ...json({ batch: { display_name: 'word-images', input_config: { file_name: file.name } } }), once: true,
  })).json();
  writeFileSync(JOB, JSON.stringify({ name: job.name, submittedAt: new Date().toISOString(), ids }, null, 1));
  console.log(`注文しました: ${ids.length} 枚、料金の目安 約 $${(ids.length * USD.batch).toFixed(2)}（入力分は別）。${job.name}`);
}

if (mode === 'fetch') {
  if (!existsSync(JOB)) die('注文の控えがありません');
  const { name, ids } = JSON.parse(readFileSync(JOB, 'utf8'));
  const job = await (await api(`${host}/v1beta/${name}`)).json();
  // 公式ドキュメントの例で項目の場所が2通りあるので、両方を見る
  const state = String(job.metadata?.state || job.state || '').replace(/^(JOB|BATCH)_STATE_/, '');
  if (/^(FAILED|CANCELLED|EXPIRED)$/.test(state)) {
    renameSync(JOB, join(OUT, `batch-${state.toLowerCase()}-${Date.now()}.json`));
    die(`注文は ${state} で終わりました: ${JSON.stringify(job.error || job.metadata?.error || '理由の記載なし')}`);
  }
  if (state !== 'SUCCEEDED') { console.log(`まだです（${state || '状態不明'}）`); process.exit(0); }
  const result = job.response?.responsesFile || job.dest?.fileName || job.metadata?.output?.responsesFile;
  if (!result) die(`結果ファイルの場所が分かりません。応答の項目: ${Object.keys(job).join(', ')}`);
  // 結果は数百MBになり、1つの文字列には入らない。1行（1枚）ずつ読んで保存する
  const res = await api(`${host}/download/v1beta/${result}:download?alt=media`);
  const left = new Set(ids); let made = 0;
  for await (const line of createInterface({ input: Readable.fromWeb(res.body), crlfDelay: Infinity })) {
    if (!line) continue;
    const r = JSON.parse(line);
    try {
      if (!left.has(r.key)) throw new Error('注文に無い key です');
      if (r.error) throw new Error(JSON.stringify(r.error));
      save(r.key, r.response);
      left.delete(r.key);
      made++;
    } catch (e) { console.error(`失敗 ${r.key}: ${e.message}`); }
  }
  renameSync(JOB, join(OUT, `batch-done-${Date.now()}.json`));
  summary(made, [...left], USD.batch);
}
