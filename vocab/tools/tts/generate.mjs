#!/usr/bin/env node
// words.csv の全語について、読み上げの mp3 を Amazon Polly の Ruth（生成AI型）・0.8倍速で作る。
//
//   npm install --no-save @aws-sdk/client-polly     （初回だけ）
//   node vocab/tools/tts/generate.mjs [--words w_record,w_lead] [--kinds word,ex1,ex2] [--force] [--out tts-compare/ruth]
//
// キーはリポジトリのルートの .env から読む（書き方は .env.example）。リポジトリのルートで実行する。
// 出力：<id>.mp3（見出し語）、<id>_ex1.mp3、<id>_ex2.mp3（例文）。アプリの音声のキーと同じ名前。
// 既にある mp3 は飛ばす。生成AI型は同じ指定でも作るたびに読みが少し変わるので、
// 聞いて合格にした mp3 は作り直さないこと（--force は --words と一緒に、直したい語だけに使う）。

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const v = m[2].replace(/^(["'])(.*)\1$/, '$2');
    if (v && process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

const VOICE = 'Ruth';
const RATE = '80%';
const PARALLEL = 5; // 生成AI型の上限は毎秒8件

// 読みの指定。語の id → { 文中の形: 指定 }。見出し語と、その語の例文に出る同じ形だけに効く（大文字小文字は区別しない）。
// 指定は IPA、または「amazon:」で始まる品詞。increase・transport・upset の IPA は、聞き比べで後ろにアクセントが来た書き方。
// 配列は、語を分けて [つづり, IPA] を順に読ませる（transfer は1語のままだと、IPA を付けても前にアクセントが来る）。
const PRONOUNCE = {
  w_increase: { increase: 'ənˈkɹis', increased: 'ənˈkɹist' },
  w_transport: { transport: 'tɹənsˈpɔɹt', transported: 'tɹənsˈpɔɹtɪd' },
  w_upset: { upset: 'əpˈsɛt' },
  w_transfer: { transfer: [['trans', 'tɹəns'], ['fer', 'ˈfɝ']], transferred: [['trans', 'tɹəns'], ['ferred', 'ˈfɝd']] },
  w_combine: { combine: 'kəmˈbaɪn', combines: 'kəmˈbaɪnz' },
  w_record: { record: 'amazon:VB' },
  w_produce: { produce: 'amazon:VB' },
  w_refuse: { refuse: 'amazon:VB' },
  w_reject: { reject: 'amazon:VB' },
  w_update: { update: 'amazon:VB' },
  w_progress: { progress: 'amazon:NN' },
  w_project: { project: 'amazon:NN' },
  w_discount: { discount: 'amazon:NN' },
  w_research: { research: 'amazon:NN' },
  w_contact: { contact: 'amazon:NN' },
  w_perfect: { perfect: 'amazon:JJ' },
  w_lead: { lead: 'lid' },
  w_series: { read: 'ɹɛd' },
  w_export: { export: 'ɪkˈspɔɹt', exports: 'ɪkˈspɔɹts' },
  w_excuse: { excuse: 'ɪkˈskjus' },
  w_graduate: { graduate: 'ˈɡɹædʒueɪt', graduated: 'ˈɡɹædʒueɪtɪd' },
  w_subject: { subject: 'amazon:NN' },
  w_several: { read: 'ɹɛd' },
  w_cry: { read: 'ɹɛd' },
  w_article: { read: 'ɹɛd' },
  w_magazine: { read: 'ɹɛd' },
  w_twice: { read: 'ɹɛd' },
  w_custom: { bow: 'baʊ' },
  w_symbol: { dove: 'dʌv' },
};

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const force = argv.includes('--force');
const OUT = opt('--out') || 'tts-compare/ruth';
const onlyWords = opt('--words')?.split(',');
const kinds = (opt('--kinds') || 'word,ex1,ex2').split(',');

function parseCsv(text) {
  const rows = []; let row = []; let f = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f); f = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = [];
    } else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function ssml(id, text) {
  const table = PRONOUNCE[id] || {};
  const body = text.split(/([A-Za-z]+(?:'[A-Za-z]+)?)/).map((t) => {
    const p = Object.hasOwn(table, t.toLowerCase()) && table[t.toLowerCase()];
    if (!p) return xml(t);
    const ph = (w, ipa) => `<phoneme alphabet="ipa" ph="${ipa}">${w}</phoneme>`;
    if (Array.isArray(p)) return p.map(([w, ipa]) => ph(w, ipa)).join(' ');
    return p.startsWith('amazon:') ? `<w role="${p}">${t}</w>` : ph(t, p);
  }).join('');
  return `<speak><prosody rate="${RATE}">${body}</prosody></speak>`;
}

const all = parseCsv(readFileSync('vocab/words.csv', 'utf8').replace(/^\uFEFF/, ''));
const ids = new Set(all.map((w) => w.id));
for (const id of onlyWords || []) if (!ids.has(id)) { console.error(`words.csv に ${id} がありません`); process.exit(1); }

const jobs = [];
for (const w of all) {
  if (onlyWords && !onlyWords.includes(w.id)) continue;
  for (const [kind, key, text] of [
    ['word', w.id, `${w.headword}.`], // 文末に「.」を付けて、言い切りで読ませる
    ['ex1', `${w.id}_ex1`, w.example1_en],
    ['ex2', `${w.id}_ex2`, w.example2_en],
  ]) {
    if (!kinds.includes(kind) || !text) continue;
    const file = join(OUT, `${key}.mp3`);
    if (existsSync(file) && !force) continue;
    jobs.push({ id: w.id, key, text, file });
  }
}

const { PollyClient, SynthesizeSpeechCommand } = await import('@aws-sdk/client-polly');
const client = new PollyClient({ region: process.env.AWS_REGION || 'us-east-1', maxAttempts: 8, retryMode: 'adaptive' });
mkdirSync(OUT, { recursive: true });
console.log(`作る mp3：${jobs.length}`);
let next = 0; let done = 0; let chars = 0; let stop = false; const failed = [];
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  while (next < jobs.length && !stop) {
    const j = jobs[next++];
    try {
      const res = await client.send(new SynthesizeSpeechCommand({
        Engine: 'generative', VoiceId: VOICE, OutputFormat: 'mp3', SampleRate: '24000', TextType: 'ssml', Text: ssml(j.id, j.text),
      }));
      const buf = Buffer.from(await res.AudioStream.transformToByteArray());
      if (!buf.length) throw new Error('音声が空');
      writeFileSync(j.file, buf);
      chars += j.text.length; done++;
      if (done % 250 === 0) console.log(`${done} / ${jobs.length}`);
    } catch (e) {
      failed.push(j.key);
      console.error(`${j.key}: ${e.name} ${e.message}`);
      if (failed.length >= 10) stop = true;
    }
  }
}));
console.log(`できた ${done}、失敗 ${failed.length}、合成 ${chars} 字`);
if (failed.length) { console.log(`失敗：${failed.join(',')}`); process.exitCode = 1; }
if (stop) console.log('失敗が続いたので途中で止めました。もう一度実行すると、残りだけを作ります');
