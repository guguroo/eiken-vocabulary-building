// ことだまの絵をアプリに出す。html() が返す canvas を画面に置くと、自動で絵を読みこんで動かす。
// 動かすのは見えているものだけ。still（ずかん・カード）は1回だけ描いて止める（Fire で重くならないように）。
import { Puppet, Kotodama } from './puppet.js';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let rig = null;
const sheets = new Map();   // id → 部品ごとの絵（Promise）
const live = new Map();     // canvas → { p: 動き, see: 見えているか }

const loadRig = () => (rig ||= fetch('kd/rig.json').then((r) => r.json()).catch((e) => { rig = null; throw e; }));
function load(id) {
  if (!sheets.has(id)) {
    const image = new Promise((ok, ng) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = ng;
      i.src = `kd/${id}.webp`;
    });
    // 1枚にまとめた絵を、部品ごとに切り分ける
    sheets.set(id, Promise.all([loadRig(), image]).then(([r, i]) => Object.fromEntries(Object.entries(r[id].parts).map(([n, p]) => {
      const c = document.createElement('canvas');
      c.width = p.uw;
      c.height = p.vh;
      c.getContext('2d').drawImage(i, -p.u, -p.v);
      return [n, c];
    }))).catch((e) => { sheets.delete(id); throw e; }));
  }
  return sheets.get(id);
}

// 向きを変えるための計算（体の形と、向きを変えた絵）は重いので、同じことだまで使いまわす
const shapes = new Map();
const measure = Kotodama.prototype.shape;
Kotodama.prototype.shape = function shape() {
  const id = this.canvas.dataset.kd;
  if (!shapes.has(id)) shapes.set(id, measure.call(this));
  return shapes.get(id);
};

// 語のステージ（0〜5）を、赤ちゃん・子ども・大人の3段にする
const idOf = (word, stage) => `${(word.themes && word.themes[0]) || 'general'}_${stage >= 5 ? 3 : stage >= 3 ? 2 : 1}`;

// 先に読みこんでおく（たまごが割れた瞬間に出せるように）
export const preload = (word, stage) => Promise.all([loadRig(), load(idOf(word, stage))]).catch(() => {});

// move：出たときの動き（idle / walk / joy / hit / sad）。idle と walk はくり返し、ほかは終わると idle に戻る。wait：動き出すまでのミリ秒。then と at：at ミリ秒後に次の動きへ
export function html(word, stage = 1, { move = 'idle', wait = 0, then = '', at = 0, still = false, silhouette = false } = {}) {
  return `<canvas class="kd" role="img" aria-label="${silhouette ? 'まだ会っていないことだま' : `${word.headword}のことだま`}" data-kd="${idOf(word, stage)}" data-move="${move}" data-wait="${wait}"${then ? ` data-then="${then}" data-at="${at}"` : ''}${still ? ' data-still' : ''}${silhouette ? ' data-sil' : ''}></canvas>`;
}

export function play(canvas, move) {
  const o = live.get(canvas);
  if (o && o.p && !reduced()) o.p.play(move);
  else if (canvas) canvas.dataset.move = move;
}

function silhouette(c) {
  const g = c.getContext('2d'), s = c.width;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#9e9e9e';
  g.fillRect(0, 0, s, s);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#fff';
  g.font = `${s * 0.34}px "Mochiy Pop One", sans-serif`;
  g.textAlign = 'center';
  g.fillText('?', s / 2, s * 0.72);
}

async function start(c) {
  const o = live.get(c);
  if (!o || o.begun) return;
  o.begun = true;
  const id = c.dataset.kd;
  try {
    const [r, parts] = await Promise.all([loadRig(), load(id)]);
    if (!live.has(c)) return;
    c.width = c.height = Math.round(c.offsetWidth * Math.min(2, window.devicePixelRatio || 1));
    const p = id === 'food_2' ? new Puppet(c, 'pot', r[id].parts, parts) : new Kotodama(c, id, r[id], parts);
    const now = performance.now() / 1000;
    if ('still' in c.dataset || 'sil' in c.dataset || reduced()) {
      p.tick(0);
      if ('sil' in c.dataset) silhouette(c);
      live.delete(c);
      eye.unobserve(c);
      return;
    }
    // みんなが同じ動きにならないように、まばたきなどの時間をずらす
    p.now = p.start = now - Math.random() * 3;
    p.tick(now);
    o.p = p;
    const { move, wait, then, at } = c.dataset;
    if (move !== 'idle') setTimeout(() => { p.now = performance.now() / 1000; p.play(c.dataset.move); }, Number(wait));
    if (then) setTimeout(() => p.play(then), Number(at));
    run();
  } catch { o.begun = false; /* 絵が読めないときは空のまま。次に見えたときにやり直す */ }
}

const eye = new IntersectionObserver((es) => {
  for (const e of es) {
    const o = live.get(e.target);
    if (!o) continue;
    o.see = e.isIntersecting;
    if (o.see) start(e.target);
  }
  run();
}, { rootMargin: '60px' });

let on = false, last = 0;
function run() { if (!on) { on = true; requestAnimationFrame(frame); } }
function frame(ms) {
  if (ms - last < 30) { requestAnimationFrame(frame); return; }   // 1秒に30コマまで（電池と重さのため）
  last = ms;
  let any = false;
  for (const [c, o] of live) {
    if (!c.isConnected) { live.delete(c); eye.unobserve(c); continue; }
    if (o.p && o.see) { o.p.tick(ms / 1000); any = true; }
  }
  on = any;
  if (on) requestAnimationFrame(frame);
}

// 画面に置かれた canvas を見つける
new MutationObserver((ms) => {
  for (const m of ms) for (const n of m.addedNodes) {
    if (n.nodeType !== 1) continue;
    for (const c of n.matches('canvas.kd') ? [n] : n.querySelectorAll('canvas.kd')) {
      if (!live.has(c)) { live.set(c, { p: null, see: false, begun: false }); eye.observe(c); }
    }
  }
}).observe(document.documentElement, { childList: true, subtree: true });
