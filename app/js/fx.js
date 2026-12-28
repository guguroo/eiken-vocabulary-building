// 演出（動き）。学習の中身には関わらない。音は audio.sfx、絵は kotodama.js のものを使う。
// 動かすのは位置・大きさ・回転・透明度だけ（Fire で重くならないように）。「動きを減らす」設定のときは飛び散る星を出さず、CSS の動きも止まる。
import { el, esc, sleep } from './util.js';
import * as audio from './audio.js';
import * as K from './kotodama.js';
import * as kd from './kd.js';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const COLORS = ['#ffca28', '#ff8a65', '#4dd0e1', '#aed581', '#f48fb1'];

// 要素のまん中から星が飛び散る
export function burst(target, n = 8, spread = 110) {
  if (!target || reduced()) return;
  const r = target.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    s.className = 'star';
    s.style.left = `${r.left + r.width / 2}px`;
    s.style.top = `${r.top + r.height / 2}px`;
    s.style.background = COLORS[i % COLORS.length];
    document.body.appendChild(s);
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    const d = spread * (0.7 + Math.random() * 0.5);
    const x = Math.cos(a) * (d + r.width / 4), y = Math.sin(a) * d;
    s.animate([
      { transform: 'translate(-50%, -50%) scale(.3)', opacity: 1 },
      { transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(1.1) rotate(160deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(calc(-50% + ${x * 1.1}px), calc(-50% + ${y * 1.1 + 30}px)) scale(.5) rotate(240deg)`, opacity: 0 },
    ], { duration: 800, easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => s.remove();
  }
}

// 「〇れんぞく」。うしろで光が回り、文字の上を光が走り、まわりがきらきらする。5問、10問で色が豪華になる
export function comboBadge(n) {
  const lv = n >= 10 ? 3 : n >= 5 ? 2 : 1;
  return `<span class="combo lv${lv}"><i class="rays"></i>${[1, 2, 3, 4, 5].map((k) => `<i class="twinkle t${k}"></i>`).join('')}<span class="combo-body"><b>${n}</b>れんぞく</span></span>`;
}

// 光の輪が広がる（5問れんぞくなど）
export function ring(target) {
  if (!target || reduced()) return;
  const r = target.getBoundingClientRect();
  const e = el('<i class="ring"></i>');
  e.style.left = `${r.left + r.width / 2}px`;
  e.style.top = `${r.top + r.height / 2}px`;
  document.body.appendChild(e);
  e.animate([{ transform: 'translate(-50%, -50%) scale(.2)', opacity: 1 }, { transform: 'translate(-50%, -50%) scale(1.6)', opacity: 0 }],
    { duration: 700, easing: 'ease-out' }).onfinish = () => e.remove();
}

// from を to の位置まで飛ばす。scale は着いたときの大きさ
export function flyTo(from, to, { ms = 450, scale = 0.4, back = false } = {}) {
  if (!from || !to || reduced()) return Promise.resolve();
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const x = b.left + b.width / 2 - a.left - a.width / 2 - (back ? a.width * 0.62 : 0), y = b.top + b.height / 2 - a.top - a.height / 2;
  const there = `translate(${x}px, ${y}px) scale(${scale})`;
  const mid = `translate(${x * 0.4}px, ${y * 0.4 - 50}px) scale(1.1)`;
  // back：飛んでいって、しばらくそこにいて（こうげきの動きを見せる）、もどる
  const frames = back
    ? [{ transform: 'none' }, { transform: mid, offset: 0.14 }, { transform: there, offset: 0.3 }, { transform: there, offset: 0.78 }, { transform: 'none' }]
    : [{ transform: 'none' }, { transform: mid, offset: 0.4 }, { transform: there }];
  return from.animate(frames, { duration: ms, easing: 'ease-in-out', fill: back ? 'none' : 'forwards' }).finished.catch(() => {});
}

// 画面いっぱいの場面。ms たつか、タップすると先へ進む
export function scene(html, ms, sound) {
  const ov = el(`<div class="scene">${html}<div class="skip">タップで つぎへ</div></div>`);
  document.body.appendChild(ov);
  audio.stop();
  audio.sfx(sound);
  return new Promise((resolve) => {
    let done = false;
    const end = () => { if (!done) { done = true; audio.stopSfx(); ov.remove(); resolve(); } };
    setTimeout(end, ms);
    setTimeout(() => ov.addEventListener('click', end), 300);   // 答えのタップのつづきで飛ばさないように
  });
}

// もやもやが何かの説明（はじめて会ったときだけ）
export function monsterIntro() {
  const ov = el(`<div class="overlay"><div class="panel foe-intro"><h2>もやもやが あらわれた！</h2>
    <div class="foe-intro-row"><div class="foe">${K.monster(1)}${K.gauge(5, 5)}</div>
      <p>ことばを <b>もっていってしまう</b> あいてだよ。<br>せいかいすると、下の <b>ゲージ</b>が へるよ。<br>ゲージが なくなったら、もやもやが 晴れる！</p></div>
    <button class="btn primary ok">わかった！</button></div></div>`);
  document.body.appendChild(ov);
  audio.stop();
  audio.sfx('appear');
  return new Promise((res) => ov.querySelector('.ok').addEventListener('click', () => { ov.remove(); res(); }, { once: true }));
}

export function monsterCleared(n) {
  const p = scene(`<div class="sky">${K.sun()}<div class="cleared-foe">${K.monster(0.4, n)}</div></div>
    <div class="scene-title">もやもやが 晴れた！</div>`, 3400, 'clear');
  setTimeout(() => burst(document.querySelector('.scene .sky'), 16, 200), 500);
  return p;
}

// 進化。いちどに何びきでも1つの場面で見せる（多い日も長くならないように）
export function evolve(list) {
  const show = list.slice(0, 4);
  const p = scene(`<div class="scene-title">おや？ ことだまの ようすが…</div>
    <div class="evo n${show.length}">${show.map((e) => `<div class="evo-one"><div class="evo-old">${kd.html(e.w, e.from, { still: true })}</div><div class="evo-new">${kd.html(e.w, e.stage, { move: 'joy', wait: 1900 })}</div>
      <div class="k-name">${esc(e.w.headword)}</div></div>`).join('')}</div>
    <div class="scene-title late">しんか した！${list.length > show.length ? `（ほかにも ${list.length - show.length}ひき）` : ''}</div>`, 3400, 'evolve');
  setTimeout(() => document.querySelectorAll('.scene .evo-one').forEach((x) => burst(x, 7, 100)), 1500);
  return p;
}

export function islandOpened(theme) {
  const i = K.ISLANDS[theme];
  const p = scene(`<div class="scene-title">${i.name}が ひらいた！</div>
    <div class="open-isle"><span class="i-icon">${i.icon}</span><span class="open-flag">🚩</span><i class="cloud l"></i><i class="cloud r"></i></div>
    <div class="scene-note">この島の ことばを たくさん おぼえたね</div>`, 3400, 'island');
  setTimeout(() => burst(document.querySelector('.scene .open-isle'), 24, 230), 1100);
  return p;
}

// からのかけらが飛び散って落ちる。(x, y) は画面の上の位置
const SHARDS = ['M2 4 L18 1 L14 17Z', 'M1 9 L10 1 L19 8 L12 18Z', 'M3 2 L17 6 L9 19Z', 'M2 7 L15 2 L18 13 L7 17Z'];
function shards(x, y, n, power) {
  if (reduced()) return;
  for (let i = 0; i < n; i++) {
    const s = el(`<svg class="shard" viewBox="0 0 20 20"><path d="${SHARDS[i % SHARDS.length]}" fill="${i % 3 ? '#fff1c9' : '#ffd97a'}" stroke="#ffb300" stroke-width="1.5" stroke-linejoin="round"/></svg>`);
    const size = 10 + Math.random() * 16, a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5;
    const v = power * (0.6 + Math.random() * 0.8), vx = Math.cos(a) * v, vy = Math.sin(a) * v - power * 0.35, turn = (Math.random() - 0.5) * 1100;
    s.style.cssText = `left:${x - size / 2}px; top:${y - size / 2}px; width:${size}px; height:${size}px`;
    document.body.appendChild(s);
    const life = 0.75 + Math.random() * 0.35;
    // 投げ上げて落ちる線を、短い直線をつないで作る
    const frames = [...Array(9)].map((_, k) => {
      const t = (k / 8) * life;
      return { transform: `translate(${vx * t}px, ${vy * t + 620 * t * t}px) rotate(${turn * t}deg)`, opacity: k < 7 ? 1 : (8 - k) * 0.6 };
    });
    s.animate(frames, { duration: life * 1000 }).onfinish = () => s.remove();
  }
}

// 光のつぶが、まわりからゆっくり上がっていく
function glitter(x, y, n) {
  if (reduced()) return;
  for (let i = 0; i < n; i++) {
    const s = el('<i class="mote"></i>');
    const size = 10 + Math.random() * 18, dx = (Math.random() - 0.5) * 520, dy = Math.random() * 150 - 20, up = 130 + Math.random() * 150;
    s.style.cssText = `left:${x + dx}px; top:${y + dy}px; width:${size}px; height:${size}px; background:${['#fff', '#ffe082', '#ffccbc', '#fff59d', '#f8bbd0'][i % 5]}`;
    document.body.appendChild(s);
    s.animate([
      { transform: 'translateY(0) scale(0)', opacity: 0 },
      { transform: `translateY(${-up * 0.3}px) scale(1.1) rotate(40deg)`, opacity: 1, offset: 0.3 },
      { transform: `translateY(${-up * 0.65}px) scale(.6) rotate(80deg)`, opacity: 0.8, offset: 0.65 },
      { transform: `translateY(${-up}px) scale(0) rotate(120deg)`, opacity: 0 },
    ], { duration: 1300 + Math.random() * 700, delay: Math.random() * 700, fill: 'both' }).onfinish = () => s.remove();
  }
}

function shake(e, power, ms) {
  if (reduced()) return;
  const n = Math.round(ms / 45);
  e.animate([...Array(n + 1)].map((_, i) => {
    const k = i === 0 || i === n ? 0 : (i % 2 ? 1 : -1) * power * (ms > 500 ? 0.4 + 0.6 * (i / n) : 1 - i / n);   // 長いときはだんだん強く、短いときはだんだん弱く
    return { transform: `translateX(${k * 0.7}px) rotate(${k}deg)` };
  }), { duration: ms, composite: 'add' });   // ゆれる動きに足す
}

// たまごを3回たたくと、ひびが広がり、光があふれて、ことだまが生まれる
export async function hatch(area, w) {
  const hint = area.querySelector('.hint'), body = area.querySelector('.egg-body'), shell = body.querySelector('.egg');
  const at = (px, py) => { const r = body.getBoundingClientRect(); return [r.left + r.width * px, r.top + r.height * py]; };
  for (let k = 1; k <= 3; k++) {
    await new Promise((res) => area.addEventListener('click', res, { once: true }));
    audio.unlock();
    area.classList.add(`k${k}`);
    shell.classList.add(`c${k}`);
    shake(shell, 5 + k * 3, 260 + k * 60);
    audio.sfx('crack', { level: k });
    shards(...at(0.5, 0.52), 3 + k * 2, 170 + k * 40);
    if (k > 1) { shards(...at(0.3, 0.52), k, 170); shards(...at(0.7, 0.5), k, 170); }
    hint.textContent = ['もう いちど！', 'あと すこし！', ''][k - 1];
  }
  await sleep(380);
  if (!area.isConnected) return;
  // 光がもれて、ふるえがだんだん強くなる
  area.classList.add('swell');
  shake(shell, 9, 800);
  audio.sfx('swell');
  await sleep(800);
  if (!area.isConnected) return;
  const [x, y] = at(0.5, 0.5);
  area.classList.add('hatched');
  body.innerHTML = `<div class="hatch" style="--x:${x}px; --y:${y}px"><i class="halo"></i><i class="god-rays"></i><i class="god-rays two"></i>${kd.html(w, 1, { move: 'joy', wait: 950 })}${K.eggHalf(false)}${K.eggHalf(true)}<i class="flash"></i></div>`;
  hint.textContent = 'うまれた！';
  audio.sfx('hatch');
  shards(x, y, 22, 360);
  setTimeout(() => burst(body, 12, 210), 180);
  glitter(x, y, 24);
  // 見とれる時間をとる。2回目からは待ちきれないこともあるので、少したったらタップで先へ進める
  await Promise.race([sleep(2900), sleep(1100).then(() => new Promise((res) => area.addEventListener('click', res, { once: true })))]);
  audio.stopSfx();
}

// 今日の分を進む道。from〜to は 0〜1
export function road(buddies, from, to) {
  return `<div class="road" style="--from:${from * 100}%; --to:${to * 100}%"><i class="road-line"></i><span class="road-goal">🚩</span>
    <div class="walkers">${buddies.map((w) => kd.html(w.w, w.stage, { move: 'walk', then: 'joy', at: 1600 })).join('')}</div></div>`;
}
