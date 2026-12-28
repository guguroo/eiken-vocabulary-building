// BGM。場面の名前（home、島の種類、result）で曲を切りかえる。曲は tools/bgm.py で作り、bgm/ に置く。
// 英語の音声や長い効果音が鳴っている間は audio.js から hold() が呼ばれて小さくなる。ききとりクイズでは quiet() で消す。

const BASE = { home: 0.42, result: 0.5 };   // ほかの曲（問題の間）は PLAY
const PLAY = 0.3;
const DUCK = 0.25;         // そのときは、ふだんの4分の1にする
const GROUP = {            // 島 → 曲
  nature: ['nature', 'free'], life: ['home', 'food', 'people', 'health'],
  town: ['town', 'travel', 'work', 'society'], magic: ['school', 'science', 'general'],
};

let ctx = null, out = null;
let list = {};             // 曲名 → { v: 中身の版, lap: 1周の秒数（0は1回だけ） }
let vol = 1;               // 0＝なし、0.5＝小さい、1＝ふつう
let want = null;           // 流したい曲
let playing = null;        // { name, src, gain }
const holds = new Set();   // 小さくしている理由（voice、sfx）
let silent = false, away = false;
let turn = 0;
let cached = null;         // 展開した曲は大きいので、1曲だけ持つ

export function init(tracks) { list = tracks || {}; }

export const forIsland = (t) => Object.keys(GROUP).find((g) => GROUP[g].includes(t)) || 'magic';

// 最初のタップのあと、audio.unlock() から呼ばれる
export function start(c) {
  if (ctx === c) return;
  ctx = c;
  out = ctx.createGain();
  out.gain.value = level();
  out.connect(ctx.destination);
  sync();
}

const level = () => (silent || away ? 0 : vol * (holds.size ? DUCK : 1));
function fade(sec) {
  if (!out) return;
  out.gain.cancelScheduledValues(ctx.currentTime);
  out.gain.setTargetAtTime(level(), ctx.currentTime, sec / 3);
}

export function play(name) { if (want !== name) { want = name; sync(); } }
export function setVolume(v) { const was = vol; vol = v; fade(0.2); if (!was !== !v) sync(); }
export function hold(why, on) {
  if (holds.has(why) === on) return;
  if (on) holds.add(why); else holds.delete(why);
  fade(on ? 0.15 : 0.6);
}
export function quiet(on) { if (silent !== on) { silent = on; fade(on ? 0.15 : 0.8); } }
// 画面を消した・ほかのアプリに移ったときは、曲ごと止める
export function setAway(on) { away = on; fade(on ? 0.05 : 0.6); if (on) end(0.05); else sync(); }

function end(sec) {
  if (!playing) return;
  const { src, gain } = playing;
  playing = null;
  gain.gain.setTargetAtTime(0, ctx.currentTime, sec / 3);
  src.stop(ctx.currentTime + sec * 2);
}

const url = (name) => `bgm/${name}.mp3?v=${list[name].v}`;

async function load(name) {
  if (cached?.name === name) return cached.buf;
  const data = await (await fetch(url(name))).arrayBuffer();
  const buf = await new Promise((res, rej) => { ctx.decodeAudioData(data, res, rej); });
  cached = { name, buf };
  return buf;
}

async function sync() {
  if (!ctx) return;
  const name = vol && !away && list[want] ? want : null;
  if ((playing?.name || null) === name) return;
  const me = ++turn;
  end(0.5);
  if (!name) return;
  let buf;
  try { buf = await load(name); } catch { return; }   // 曲が取れないときは、なしで続ける
  if (me !== turn) return;                            // 読んでいる間に、ほかの曲へ変わった
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  const { lap } = list[name];
  src.buffer = buf;
  gain.gain.value = BASE[name] || PLAY;
  src.connect(gain).connect(out);
  if (lap) {   // ファイルは「1周＋前後の続き」。ちょうど1周ぶんをくり返すと、つなぎ目が出ない
    src.loop = true;
    src.loopStart = 0.3;
    src.loopEnd = 0.3 + lap;
    src.start(0, 0.3);
  } else {     // 1回だけの曲は、終わったらホームの曲へ
    src.onended = () => { if (playing?.src === src) { playing = null; if (want === name) play('home'); } };
    src.start();
  }
  playing = { name, src, gain };
}

// オフラインでも鳴るように、全部の曲を先に保存しておく（置き場は sw.js の AUDIO_CACHE と同じ）
export async function save() {
  if (!('caches' in window)) return;
  try {
    const cache = await caches.open('kotodama-audio');
    for (const name of Object.keys(list)) {
      const u = new URL(url(name), location.href).href;
      if (await cache.match(u)) continue;
      const res = await fetch(u);
      if (res.status !== 200) continue;
      await cache.delete(u, { ignoreSearch: true });
      await cache.put(u, res);
    }
  } catch { /* 通信が切れたら、次に開いたときに取る */ }
}
