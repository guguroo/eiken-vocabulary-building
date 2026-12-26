#!/usr/bin/env node
// TTS の聞き比べ用サンプルを作る（Amazon Polly Neural と Google Chirp 3 HD）。
//
//   npm install --no-save @aws-sdk/client-polly     （初回だけ。Polly を使うとき）
//   node vocab/tools/tts/compare.mjs [--only polly|google] [--words w_record,w_lead,...] [--rate 80] [--force]
//
// キーはリポジトリのルートの .env から読む（.gitignore 済みでコミットされない）。書き方は .env.example。
// 同じ名前の環境変数があれば、そちらを優先する。
// Polly は話速（--rate、％。既定は 80 = 0.8倍速）と、品詞で読みが変わる語の品詞を SSML で指定して作る。
// 既にある mp3 は飛ばす。作り直すときは --force を付ける。
// 出力は tts-compare/（.gitignore 済み）。tts-compare/index.html をブラウザで開いて聞き比べる。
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

const DEFAULT_WORDS = [
  'w_record', 'w_lead', 'w_honest', 'w_ad', 'w_nod', 'w_quit',
  'w_increase', 'w_produce', 'w_refuse', 'w_transport',
  'w_progress', 'w_project', 'w_perfect', 'w_upset',
];
// 品詞でアクセントや読みが変わる語。単語だけを読ませるときは words.csv の品詞を Polly に伝える
const POS_SENSITIVE = new Set([
  'record', 'project', 'produce', 'progress', 'increase', 'perfect', 'refuse', 'reject',
  'research', 'transport', 'upset', 'discount', 'update',
]);
const POS_ROLE = { verb: 'amazon:VB', noun: 'amazon:NN', adjective: 'amazon:JJ' };
const VOICES = [
  { engine: 'polly', id: 'Joanna', label: 'Polly Joanna（女性）' },
  { engine: 'google', id: 'en-US-Chirp3-HD-Kore', label: 'Google Chirp3 Kore（女性）' },
];
const OUT = 'tts-compare';

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const only = opt('--only');
const force = argv.includes('--force');
const rate = Number(opt('--rate') ?? 80);
if (!(rate >= 20 && rate <= 200)) { console.error('--rate は 20〜200（％）で指定してください'); process.exit(1); }
const wordIds = opt('--words') ? opt('--words').split(',') : DEFAULT_WORDS;

// --- words.csv（引用符つきのカンマにも対応する小さな CSV 読み） ---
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
const words = new Map(parseCsv(readFileSync('vocab/words.csv', 'utf8')).map((w) => [w.id, w]));

// --- 合成 ---
let polly;
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function pollySsml(c) {
  const role = c.kind === '単語' && POS_SENSITIVE.has(c.w.headword) && POS_ROLE[c.w.pos];
  const body = role ? `<w role="${role}">${xml(c.w.headword)}</w>.` : xml(c.text);
  return `<speak><prosody rate="${rate}%">${body}</prosody></speak>`;
}
async function synthPolly(voiceId, ssml) {
  if (!polly) {
    const { PollyClient, SynthesizeSpeechCommand } = await import('@aws-sdk/client-polly');
    const client = new PollyClient({ region: process.env.AWS_REGION || 'us-east-1' });
    polly = (v, t) => client.send(new SynthesizeSpeechCommand({
      Engine: 'neural', OutputFormat: 'mp3', SampleRate: '24000', Text: t, TextType: 'ssml', VoiceId: v,
    }));
  }
  const res = await polly(voiceId, ssml);
  return Buffer.from(await res.AudioStream.transformToByteArray());
}
async function synthGoogle(voiceName, text) {
  const key = process.env.GOOGLE_TTS_API_KEY;
  if (!key) throw new Error('GOOGLE_TTS_API_KEY が .env にありません');
  const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: 'en-US', name: voiceName },
      audioConfig: { audioEncoding: 'MP3', sampleRateHertz: 24000 },
    }),
  });
  if (!res.ok) throw new Error(`Google ${res.status}: ${await res.text()}`);
  return Buffer.from((await res.json()).audioContent, 'base64');
}

// 単語1語は文末に「.」を付けて、下がり調子の言い切りで読ませる
const clips = [];
for (const id of wordIds) {
  const w = words.get(id);
  if (!w) { console.error(`words.csv に ${id} がありません`); process.exit(1); }
  clips.push({ key: id, text: `${w.headword}.`, kind: '単語', w });
  clips.push({ key: `${id}_ex1`, text: w.example1_en, kind: '例文1', w });
  clips.push({ key: `${id}_ex2`, text: w.example2_en, kind: '例文2', w });
}

// Polly の出力先は話速ごとに分ける（話速を変えたときに、前の音声が残って混ざらないように）
const voices = VOICES.filter((v) => !only || v.engine === only)
  .map((v) => (v.engine === 'polly' ? { ...v, dir: `${v.id}-r${rate}`, label: `${v.label} 話速${rate}%` } : { ...v, dir: v.id }));
let chars = 0; let failed = 0;
for (const v of voices) {
  const dir = join(OUT, v.dir);
  mkdirSync(dir, { recursive: true });
  for (const c of clips) {
    const file = join(dir, `${c.key}.mp3`);
    if (existsSync(file) && !force) continue;
    try {
      const buf = v.engine === 'polly' ? await synthPolly(v.id, pollySsml(c)) : await synthGoogle(v.id, c.text);
      writeFileSync(file, buf);
      chars += c.text.length;
      process.stdout.write('.');
    } catch (e) {
      failed++;
      console.error(`\n${v.label} ${c.key}: ${e.message}`);
      if (failed > 3) { console.error('失敗が続いたので止めました'); process.exit(1); }
    }
  }
}
console.log(`\n生成 ${chars} 字（今回分）`);

// --- 聞き比べページ ---
const esc = (s) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const plain = (s) => s.replace(/\{([^|}]+)\|[^}]+\}/g, '$1');
const rows = clips.map((c) => `<tr><td><b>${c.kind === '単語' ? esc(c.w.headword) : ''}</b>${c.kind === '単語' ? `<br><small>${esc(c.w.pos)}・${esc(plain(c.w.ja_meaning))}</small>` : ''}</td>
<td>${c.kind}<br><small>${esc(c.text)}</small></td>
${voices.map((v) => `<td>${existsSync(join(OUT, v.dir, `${c.key}.mp3`)) ? `<audio controls preload="none" src="${v.dir}/${c.key}.mp3"></audio>` : '—'}</td>`).join('')}</tr>`).join('\n');
writeFileSync(join(OUT, 'index.html'), `<!doctype html><meta charset="utf-8"><title>TTS 聞き比べ</title>
<style>body{font-family:sans-serif;margin:16px}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px 8px;vertical-align:top}audio{width:180px}small{color:#555}</style>
<h1>TTS 聞き比べ</h1>
<p>Polly の音声は話速${rate}%で生成済み。下の速度は、それにさらに掛かります。</p>
<p>再生速度：<label><input type="radio" name="r" value="1" checked> ふつう（1.0）</label>
<label><input type="radio" name="r" value="0.8"> ゆっくり（0.8）</label>
<label><input type="radio" name="r" value="0.7"> もっとゆっくり（0.7）</label></p>
<p>見どころ：record・increase・produce・refuse・transport は動詞なので後ろにアクセント。progress・project（名詞）・perfect（形容詞）は前にアクセント。lead は「リード」、honest は h を読まない。ad・nod・quit は短くても聞き取れるか。</p>
<table><tr><th>語</th><th>種類</th>${voices.map((v) => `<th>${esc(v.label)}</th>`).join('')}</tr>
${rows}</table>
<script>
const rate=()=>+document.querySelector('input[name=r]:checked').value;
document.querySelectorAll('audio').forEach(a=>a.addEventListener('play',()=>{a.playbackRate=rate();document.querySelectorAll('audio').forEach(b=>b!==a&&b.pause());}));
</script>
`);
console.log(`聞き比べページ：${join(OUT, 'index.html')}`);
