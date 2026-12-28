// 演出（動き）。学習の中身には関わらない。音は audio.sfx、絵は kotodama.js のものを使う。
// 動かすのは位置・大きさ・回転・透明度だけ（Fire で重くならないように）。「動きを減らす」設定のときは飛び散る星を出さず、CSS の動きも止まる。
import { el, esc, sleep } from './util.js';
import * as audio from './audio.js';
import * as K from './kotodama.js';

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
  const x = b.left + b.width / 2 - a.left - a.width / 2, y = b.top + b.height / 2 - a.top - a.height / 2;
  const there = `translate(${x}px, ${y}px) scale(${scale})`;
  const frames = [{ transform: 'none' }, { transform: `translate(${x * 0.4}px, ${y * 0.4 - 50}px) scale(1.1)`, offset: 0.4 }, { transform: there }];
  if (back) frames.push({ transform: 'none' });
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
    <div class="foe-intro-row"><div class="foe">${K.monster(1)}<div class="hp"><i style="width:100%"></i></div></div>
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
    <div class="evo n${show.length}">${show.map((e) => `<div class="evo-one"><div class="evo-old">${K.svg(e.w, e.from)}</div><div class="evo-new">${K.svg(e.w, e.stage)}</div>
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

// たまごを3回たたくと、われて、ことだまが飛び出す
export async function hatch(area, w) {
  const hint = area.querySelector('.hint');
  for (let k = 1; k <= 3; k++) {
    await new Promise((res) => area.addEventListener('click', res, { once: true }));
    audio.unlock();
    area.querySelector('.kd').outerHTML = K.egg(k);
    area.querySelector('.kd').classList.add('knock');
    audio.sfx('crack', { level: k });
    hint.textContent = k === 1 ? 'もう いちど！' : 'あと すこし！';
  }
  hint.textContent = '';
  await sleep(300);
  if (!area.isConnected) return;
  area.classList.add('hatched');
  area.querySelector('.kd').outerHTML = `<div class="hatch"><i class="flash"></i>${K.svg(w, 1)}</div>`;
  audio.sfx('hatch');
  burst(area, 14, 170);
  await sleep(1300);
}

// 今日の分を進む道。from〜to は 0〜1
export function road(buddies, from, to) {
  return `<div class="road" style="--from:${from * 100}%; --to:${to * 100}%"><i class="road-line"></i><span class="road-goal">🚩</span>
    <div class="walkers">${buddies.map((w) => K.svg(w.w, w.stage)).join('')}</div></div>`;
}
