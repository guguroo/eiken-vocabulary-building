// 音声。事前に作った mp3（audio/<キー>.mp3）を優先し、無ければ端末の英語の読み上げ、どちらも無ければ鳴らさない。
// キーの決まり：見出し語は語の id（w_safe）、例文は id に _ex1 / _ex2 を付ける（w_safe_ex1）。
// TTS サービスが決まったら mp3 を audio/ に置き、node app/tools/build.mjs を実行すると audio/index.json に一覧が入る。

import * as bgm from './bgm.js';

let files = new Map(); // キー → 中身の版（差しかえたら変わる）
let enVoice = null;
let ctx = null;
let current = null;
let rate = 1;

export async function init() {
  try {
    const r = await fetch('audio/index.json', { cache: 'no-cache' });
    if (r.ok) {
      const j = await r.json();
      files = new Map(Object.entries(j.files || {}));
      bgm.init(j.bgm);
    }
  } catch { /* オフラインでキャッシュも無いときは mp3 なし扱い */ }
  pickVoice();
  if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = pickVoice;
}

function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
  enVoice = vs.find((v) => /en[-_]US/i.test(v.lang)) || vs[0] || null;
}

export function setRate(r) { rate = r; }

// 子どもが最初にタップしたときに呼ぶ（自動再生の制限を外す）
export function unlock() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    bgm.start(ctx);
  } catch { /* 効果音なしで続ける */ }
}

export function source(key) {
  if (files.has(key)) return 'file';
  if (enVoice) return 'tts';
  return null;
}
export function canPlay(key) { return source(key) !== null; }
export function status() { return { files: files.size, tts: enVoice ? enVoice.name : null }; }

export function stop() {
  if (current) { current.pause(); current = null; }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  bgm.hold('voice', false);
}

// text は読み上げ用（mp3 が無いとき）
export function play(key, text) {
  stop();
  const src = source(key);
  if (src === 'file') {
    const a = new Audio(`audio/${key}.mp3?v=${files.get(key)}`);
    a.playbackRate = rate;
    current = a;
    const free = () => { if (current === a) bgm.hold('voice', false); };
    a.addEventListener('ended', free);
    bgm.hold('voice', true);
    return a.play().then(() => true).catch(() => { free(); return false; });
  }
  if (src === 'tts' && text) {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = enVoice;
    u.lang = enVoice.lang;
    u.rate = 0.9 * rate;
    u.onend = u.onerror = () => bgm.hold('voice', false);
    bgm.hold('voice', true);
    speechSynthesis.speak(u);
    return Promise.resolve(true);
  }
  return Promise.resolve(false);
}

// いま鳴っている mp3 が最後まで鳴り終わるのを待つ。途中で止めたときは進まない（続きを鳴らさない）。
// 端末の読み上げや音なしのときは、少し待つだけ
export function ended() {
  const a = current;
  if (!a) return new Promise((res) => setTimeout(res, 1200));
  if (a.ended) return Promise.resolve();
  return new Promise((res) => a.addEventListener('ended', res, { once: true }));
}

// ---------- 効果音（ファイル不要。プログラムで音を作る） ----------
// 1音は [波形, 高さHz, 始まり秒, 長さ秒, 大きさ, 終わりの高さHz]。波形 noise は風や煙の音（高さはこもり具合）。
// crisp は「カリッ」という短くかわいた音（高さのあたりだけを残した雑音）。7つ目に秒を書くと、そのぶんゆっくり大きくなる
const T = 'triangle', S = 'sine', N = 'noise', C = 'crisp';
const up = (fs, step, dur, vol = 0.22, type = T) => fs.map((f, i) => [type, f, i * step, dur, vol]);
// 「カリカリ」「パリパリ」。細かい音を不ぞろいな間で n 個ならべる。はじめは密で、だんだんまばらになる
const crackle = (n, len, vol, at = 0) => [...Array(n)].map((_, i) => {
  const t = i / n;
  return [C, 1700 + Math.random() * 3600, at + len * (t ** 1.4 + Math.random() * 0.6 / n), 0.015 + Math.random() * 0.035, vol * (1 - t * 0.6) * (0.5 + Math.random() * 0.5)];
});
const SOUNDS = {
  tap: () => [[S, 620, 0, 0.07, 0.12, 820]],
  // れんぞく正解で1段ずつ高くなる（ドレミソラドレミソラ。10問で上がりきる）
  ok: ({ level = 1 }) => {
    const f = 523 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21][Math.min(10, Math.max(1, level)) - 1] / 12);
    return up([f, f * 1.335], 0.11, 0.24);
  },
  crit: () => [[S, 2100, 0.2, 0.35, 0.09, 3200], [S, 3150, 0.24, 0.3, 0.05]],
  hit: () => [[N, 700, 0.58, 0.16, 0.3], [S, 190, 0.58, 0.16, 0.3, 90]],
  ng: () => [[S, 390, 0, 0.3, 0.2, 290]],
  back: () => up([1319, 1760, 2093], 0.07, 0.2, 0.09, S).map((n) => { n[2] += 0.2; return n; }),
  snap: () => [[T, 900, 0, 0.05, 0.2], [T, 1350, 0.05, 0.07, 0.16]],
  // コツンとたたく音のあとに、からがカリカリ割れる音。回を追うごとに長く、はでになる
  crack: ({ level = 1 }) => [[S, 330 - level * 30, 0, 0.07, 0.3, 150], [C, 2400, 0, 0.03, 1.1], ...crackle(8 + level * 5, 0.24 + level * 0.1, 1.9, 0.035)],
  // 生まれる直前。光がもれて高まっていく
  swell: () => [[S, 262, 0, 0.8, 0.14, 1047, 0.6], [S, 392, 0, 0.8, 0.1, 1568, 0.6], [N, 500, 0, 0.8, 0.12, 5000, 0.6],
    ...[...Array(12)].map((_, i) => [C, 2000 + Math.random() * 3000, 0.8 * (i / 12) ** 0.7, 0.025, 0.5 + i * 0.1])],
  // からがパリンと開き、明るい和音がひろがって、鈴がきらきらのぼる
  hatch: () => [[S, 170, 0, 0.18, 0.35, 60], [N, 6000, 0, 0.3, 0.2, 900], ...crackle(20, 0.45, 1.6),
    ...[262, 392, 523, 659, 784].map((f) => [T, f, 0.06, 2.4, 0.075, 0, 0.12]),
    ...[523, 659, 784, 1047, 1319, 1568, 2093].map((f, i) => [S, f, 0.12 + i * 0.075, 0.8, 0.13]),
    ...[2093, 2637, 3136, 2637, 3136, 4186].map((f, i) => [S, f, 0.85 + i * 0.16, 0.6, 0.045]),
    [T, 1047, 0.75, 1.2, 0.1], [T, 1319, 0.75, 1.2, 0.08]],
  join: () => up([784, 988, 1175], 0.09, 0.22, 0.18),
  appear: () => [[S, 220, 0, 0.5, 0.25, 330], [S, 262, 0.3, 0.45, 0.2, 196]],
  clear: () => [[N, 900, 0, 0.7, 0.16, 3500], ...up([523, 659, 784, 1047, 784, 1047], 0.13, 0.3).map((n) => { n[2] += 0.45; return n; })],
  evolve: () => [...up([392, 440, 494, 523, 587, 659, 740], 0.18, 0.2, 0.13, S), ...up([784, 988, 1175, 1568], 0.12, 0.45).map((n) => { n[2] += 1.45; return n; })],
  fan: () => [...up([523, 659, 784], 0.13, 0.25), [T, 1047, 0.42, 0.55, 0.22], [T, 784, 0.42, 0.55, 0.12]],
  stamp: () => [[S, 150, 0.35, 0.25, 0.5, 55], [N, 500, 0.35, 0.1, 0.35], ...up([784, 988, 1175, 1568], 0.09, 0.3, 0.15).map((n) => { n[2] += 0.65; return n; })],
  island: () => [[N, 600, 0, 0.9, 0.16, 2500], ...up([392, 523, 659, 784], 0.14, 0.35).map((n) => { n[2] += 0.8; return n; }),
    [T, 1047, 1.45, 0.9, 0.22], [T, 1319, 1.45, 0.9, 0.14], [T, 784, 1.45, 0.9, 0.14]],
  isle: ({ level = 0 }) => [[S, 440 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28][level % 13] / 12), 0, 0.22, 0.18]],
  go: () => [[S, 392, 0, 0.5, 0.2, 1047], ...up([784, 1047], 0.12, 0.25, 0.16).map((n) => { n[2] += 0.3; return n; })],
};

let sfxOut = null;
let sfxVol = 1;     // 0＝なし、0.5＝小さい、1＝ふつう
let noiseBuf = null;
let sfxTimer = 0;

export function setSfxVolume(v) { sfxVol = v; if (!v) stopSfx(); }

// 鳴っている効果音をやめる（場面をタップで飛ばしたとき）
export function stopSfx() {
  clearTimeout(sfxTimer);
  bgm.hold('sfx', false);
  if (!sfxOut) return;
  sfxOut.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
  sfxOut = null;
}

const speaking = () => !!current && !current.paused && !current.ended;

export function sfx(kind, opts = {}) {
  if (!ctx || !sfxVol || !SOUNDS[kind]) return;
  if (kind === 'tap' && speaking()) return;   // 英語の音声にボタンの音を重ねない
  if (!sfxOut) { sfxOut = ctx.createGain(); sfxOut.connect(ctx.destination); }
  sfxOut.gain.value = sfxVol;
  const t0 = ctx.currentTime;
  const notes = SOUNDS[kind](opts);
  // 節目の長い音（メロディーのあるもの）は、BGM とぶつからないように、鳴り終わるまで BGM を下げる
  const len = Math.max(...notes.map((n) => n[2] + n[3]));
  if (len > 0.9) {
    clearTimeout(sfxTimer);
    bgm.hold('sfx', true);
    sfxTimer = setTimeout(() => bgm.hold('sfx', false), len * 1000);
  }
  for (const [type, freq, at, dur, vol, to, attack] of notes) {
    const t = t0 + at;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (attack || (type === C ? 0.001 : Math.min(0.02, dur / 3))));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let src;
    if (type === N || type === C) {
      src = ctx.createBufferSource();
      src.buffer = noise();
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = type === C ? 'bandpass' : 'lowpass';
      if (type === C) lp.Q.value = 2;
      lp.frequency.setValueAtTime(freq, t);
      if (to) lp.frequency.exponentialRampToValueAtTime(to, t + dur);
      src.connect(lp).connect(g);
    } else {
      src = ctx.createOscillator();
      src.type = type;
      src.frequency.setValueAtTime(freq, t);
      if (to) src.frequency.exponentialRampToValueAtTime(to, t + dur);
      src.connect(g);
    }
    g.connect(sfxOut);
    if (type === C) src.start(t, Math.random() * 0.4); else src.start(t);   // 毎回ちがうところから鳴らして、同じ音が続かないように
    src.stop(t + dur + 0.02);
  }
}

function noise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
