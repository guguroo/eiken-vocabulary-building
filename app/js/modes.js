// 4つのモード（ことばのたまご、いみバトル、あなうめパズル、ききとりクイズ）の1問分の画面。
// どれも Promise を返し、答えが決まると { correct, chosenId, choiceIds, ms } で解決する。
import { esc, ruby, shuffle, el, sleep, inflectLike } from './util.js';
import * as audio from './audio.js';
import * as bgm from './bgm.js';
import * as K from './kotodama.js';
import * as kd from './kd.js';
import * as fx from './fx.js';
import { distractors, sentenceWithBlank, prog, fastMs, state, saveMeta } from './srs.js';

// 1回のぼうけんの間だけ使う、演出用の状態。main.js が startRun() で作り直し、1問ごとに retry を入れる
const FOE_HP = 5;   // もやもや1ぴきに必要な正解の数。1回のぼうけんで1〜3びき晴れるくらい
export let run;
export function startRun() {
  run = { combo: 0, retry: false, stolen: new Set(), battle: { hp: FOE_HP, max: FOE_HP, n: 0, fresh: true } };
}
startRun();

let images = new Map(); // 語の絵のキー → URL（?v= は中身の版。差しかえたら変わる）
export async function initImages() {
  try {
    const r = await fetch('images/index.json', { cache: 'no-cache' });
    const index = r.ok ? await r.json() : {};
    // 絵が2つ目の例文に合う語は、例文の順を入れかえる（はじめに見せる例文と絵をそろえる。あなうめは残りの例文を使う）
    const ex2 = new Set(index.ex2);
    for (const w of state.allWords) if (ex2.has(w.id)) w.examples.reverse();
    images = new Map(Object.entries(index.files || {}).map(([f, v]) => [f.replace(/\.\w+$/, ''), `images/${f}?v=${v}`]));
  } catch { /* 絵なし */ }
}

// 絵をすべて端末に入れておく（オフライン用）。画面を待たせないよう、うしろで少しずつ取る
export async function cacheImages() {
  if (!('caches' in window) || !images.size) return;
  try {
    const cache = await caches.open('kotodama-images');
    const want = new Set([...images.values()].map((u) => new URL(u, location.href).href));
    const have = new Set((await cache.keys()).map((r) => r.url));
    for (const u of have) if (!want.has(u)) await cache.delete(u);
    for (const u of want) if (!have.has(u)) await cache.add(u);
  } catch { /* 通信が切れたら、次に開いたときに続きから取る */ }
}

const imageUrl = (w) => images.get(w.imageKey || w.id);

// 例文に添える絵。まだ無い語と、読みこめなかったときは何も出さない
export function picture(w) {
  const url = imageUrl(w);
  return url ? `<img class="pic" src="${esc(url)}" alt="" onerror="this.remove()">` : '';
}

function highlight(sentence, w) {
  const re = new RegExp(`\\b(${w.headword}[a-z]*)\\b`, 'i');
  return esc(sentence).replace(re, '<b>$1</b>');
}

function speakBtn(key, text, label = '') {
  const can = audio.canPlay(key);
  return `<button class="speak ${can ? '' : 'off'}" data-key="${esc(key)}" data-text="${esc(text)}" aria-label="音声を再生">🔊${label}</button>`;
}
function wireSpeak(root) {
  root.querySelectorAll('.speak').forEach((b) => b.addEventListener('click', () => {
    audio.unlock();
    audio.play(b.dataset.key, b.dataset.text).then((ok) => { if (!ok) b.classList.add('off'); });
  }));
}

// 選択肢をならべて、タップを待つ
function choose(root, options, correctId, { cls = '' } = {}) {
  const box = root.querySelector('.choices');
  box.className = `choices ${cls} n${options.length}`;
  if (cls !== 'diag') root.classList.add('quiz');   // 上に「せいかい！」を出す場所をあけておく
  box.innerHTML = options.map((o) => `<button class="choice" data-id="${esc(o.id)}">${o.html}</button>`).join('');
  const t0 = performance.now();
  return new Promise((resolve) => {
    box.addEventListener('click', function onClick(e) {
      const b = e.target.closest('.choice');
      if (!b) return;
      box.removeEventListener('click', onClick);
      const ms = Math.round(performance.now() - t0);
      const chosenId = b.dataset.id;
      const correct = chosenId === correctId;
      box.querySelectorAll('.choice').forEach((x) => {
        x.disabled = true;
        if (x.dataset.id === correctId) x.classList.add('right');
      });
      if (!correct) b.classList.add('wrong');
      resolve({ correct, chosenId: chosenId === '_dk' ? null : chosenId, choiceIds: options.map((o) => o.id), ms });
    });
  });
}

// 正誤の表示（色だけにたよらず ○× と音でも）
async function feedback(root, w, r, { battle = false } = {}) {
  audio.stop();   // 英語の途中で答えたら、音声を止めてから効果音を鳴らす
  run.combo = r.correct ? run.combo + 1 : 0;
  const { combo } = run;
  const crit = battle && r.correct && r.ms <= fastMs() / 2;
  const regained = r.correct && run.retry;
  audio.sfx(r.correct ? 'ok' : 'ng', { level: combo });
  const msg = r.correct ? (regained ? (run.stolen.has(w.id) ? 'とりかえした！' : 'こんどは できた！') : crit ? 'クリティカル！' : 'せいかい！') : 'ざんねん';
  // 単語の上に大きく出す。1文字ずつ跳ねる
  const fb = el(`<div class="feedback ${r.correct ? 'ok' : 'ng'} ${crit ? 'crit' : ''}" role="status" aria-label="${msg}"><span class="mark">${r.correct ? '○' : '×'}</span>
    <span class="msg" aria-hidden="true">${[...msg].map((c, i) => `<i style="animation-delay:${i * 40}ms">${c}</i>`).join('')}</span>
    ${combo >= 3 ? fx.comboBadge(combo) : ''}</div>`);
  root.appendChild(fb);
  if (r.correct) {
    const right = root.querySelector('.choice.right');
    // いみバトルでは、もやもやの左にいる仲間がその場でこうげきする。ほかの問題では、答えた語のことだまが出てきて喜ぶ
    const buddy = battle ? root.querySelector('.fighter')
      : root.appendChild(el(`<div class="buddy ${combo % 10 === 0 ? 'spin' : ''}">${kd.html(w, prog(w.id).stage, { move: 'joy' })}</div>`));
    fx.burst(right, combo >= 3 ? 8 : 6, combo >= 3 ? 130 : 100);
    if (combo % 5 === 0) fx.ring(right);
    if (crit) audio.sfx('crit');
    if (regained) {
      audio.sfx('back');
      const card = el(`<div class="word-card">${esc(w.headword)}</div>`);
      root.appendChild(card);
      fx.flyTo(card, buddy, { ms: 600 }).then(() => card.remove());
    }
    if (battle) {
      audio.sfx('hit');
kd.play(buddy.querySelector('.kd'), 'hit');
    }
    await sleep(battle ? 1250 : 900);   // こうげきは、道具をふりおろして もどるまで待つ
    return;
  }
  if (battle) {
    run.stolen.add(w.id);
    const foe = root.querySelector('.foe');
    foe.insertAdjacentHTML('beforeend', `<div class="word-card stolen">${esc(w.headword)}</div>`);
    foe.classList.add('leave');
    await sleep(800);
  } else await sleep(350);
  // まちがえたときは、正しい答えと例文を見せてから次へ
  const ex = w.examples[0];
  const more = el(`<div class="answer-card">
    <div class="with-pic">${picture(w)}<div class="beside">
      <div class="ac-word">${esc(w.headword)} ${speakBtn(w.id, w.headword)}</div>
      <div class="ac-ja">${ruby(w.jaMeaning)}</div>
      <div class="ac-ex">${highlight(ex.en, w)} ${speakBtn(ex.key, ex.en)}<br><span class="ja">${ruby(ex.ja)}</span></div></div></div>
    ${battle ? '<div class="note">もやもやがことばを持っていった！あとで取りかえそう</div>' : '<div class="note">あとでもう一度出てくるよ</div>'}
    <button class="btn primary next">つぎへ</button></div>`);
  root.appendChild(more);
  wireSpeak(more);
  await new Promise((res) => more.querySelector('.next').addEventListener('click', res, { once: true }));
}

function frame(stage, title, body) {
  stage.innerHTML = `<div class="q"><div class="q-title">${title}</div>${body}<div class="choices"></div></div>`;
  return stage.querySelector('.q');
}

// ---------- ことばのたまご（新しい語との出会い） ----------
export async function egg(stage, w) {
  const q = frame(stage, 'あたらしいことだまのたまごを見つけた！', `<div class="egg-area"><div class="egg-body">${K.egg()}</div><div class="hint">たまごを 3回 タップしてね</div></div>`);
  kd.preload(w, 1);
  await fx.hatch(q.querySelector('.egg-area'), w);
  const ex = w.examples[0];
  q.querySelector('.egg-area').outerHTML = `<div class="meet">
    ${picture(w)}
    <div class="meet-text">
      <div class="headword">${esc(w.headword)} ${speakBtn(w.id, w.headword)}</div>
      <div class="ex">${highlight(ex.en, w)} ${speakBtn(ex.key, ex.en)}</div>
      <div class="ja reveal">${ruby(ex.ja)}</div>
      <div class="meaning reveal">いみ：<b>${ruby(w.jaMeaning)}</b></div>
      ${w.jaConcept ? `<div class="concept reveal">💡 ${ruby(w.jaConcept)}</div>` : ''}
    </div></div>`;
  q.querySelector('.q-title').textContent = `${w.headword} の ことだまに であった！`;
  q.insertAdjacentHTML('beforeend', '<button class="btn primary got">おぼえた！</button>');
  wireSpeak(q);
  audio.play(w.id, w.headword).then(() => audio.ended()).then(() => sleep(400)).then(() => audio.play(ex.key, ex.en));
  await new Promise((res) => q.querySelector('.got').addEventListener('click', res, { once: true }));
  audio.stop();
  // 意味と訳をかくしてから聞く（見くらべではなく、思い出して答えるように）
  q.querySelector('.got').remove();
  q.querySelector('.meet').outerHTML = `<div class="meet recall">
    <div class="meet-text"><div class="headword">${esc(w.headword)} ${speakBtn(w.id, w.headword)}</div></div></div>`;
  wireSpeak(q);
  q.querySelector('.q-title').textContent = `${w.headword} の いみは どっちだった？`;
  const [d] = await distractors(w, 2, 0);
  const opts = shuffle([{ id: w.id, html: ruby(w.jaMeaning.split('、')[0]) }, { id: d.id, html: ruby(d.jaMeaning.split('、')[0]) }]);
  const r = await choose(q, opts, w.id, { cls: 'two' });
  await feedback(q, w, r);
  // 声に出して言ってみよう（録音はしない。言えたら自分でタップ）
  await sayIt(stage, w, true);
  return r;
}

export async function sayIt(stage, w, joined = false) {
  const ex = w.examples[0];
  stage.innerHTML = `<div class="q say">
    ${joined ? `<div class="joined"><span class="join-kd">${kd.html(w, 1, { move: 'joy', wait: 500 })}</span><div><b>${esc(w.headword)}</b> のことだまが なかまになった！</div></div>` : ''}
    <div class="q-title">声に出して言ってみよう</div>
    <div class="with-pic">${picture(w)}<div class="beside">
      <div class="headword">${esc(w.headword)} ${speakBtn(w.id, w.headword)}</div>
      <div class="ex">${highlight(ex.en, w)} ${speakBtn(ex.key, ex.en)}</div>
      <button class="btn primary said">いえた！</button></div></div></div>`;
  wireSpeak(stage);
  const said = new Promise((res) => stage.querySelector('.said').addEventListener('click', () => res(true), { once: true }));
  if (joined) audio.sfx('join');
  const early = await Promise.race([said, sleep(joined ? 450 : 0)]);   // 仲間入りの音が終わってから英語を鳴らす
  if (!early && stage.isConnected) audio.play(w.id, w.headword);
  await said;
  audio.stop();
  if (joined) {   // ずかんへ飛んでいく
    audio.sfx('snap');
    const book = el('<div class="book">📖</div>');
    stage.querySelector('.q').appendChild(book);
    await fx.flyTo(stage.querySelector('.join-kd'), book, { ms: 500, scale: 0.2 });
  }
}

// ---------- いみバトル（英語→日本語。ステージ1は3択、ステージ3は日本語→英語） ----------
export async function imi(stage, w, reverse = false) {
  const { battle } = run;
  if (!state.meta.metMonster) {
    stage.innerHTML = '';
    await fx.monsterIntro();
    state.meta.metMonster = true;
    await saveMeta();
  }
  const s = prog(w.id).stage;
  const ds = await distractors(w, s <= 1 ? 3 : 4, s);
  const hp = battle.hp / battle.max;
  // いっしょにたたかう仲間。もやもや1ぴきごとに交代。答えの手がかりにならないように、出題中の語は選ばない
  if (!battle.ally || battle.ally.id === w.id) battle.ally = shuffle(state.words.filter((x) => prog(x.id).stage >= 1 && x.id !== w.id))[0] || w;
  const prompt = reverse
    ? `<div class="prompt ja-prompt">${ruby(w.jaMeaning)}</div>`
    : `<div class="prompt">${esc(w.headword)} ${speakBtn(w.id, w.headword)}</div>`;
  const q = frame(stage, reverse ? 'この いみの <ruby>英語<rt>えいご</rt></ruby>は どれ？' : 'この ことばの いみは どれ？',
    `<div class="battle"><div class="fighter">${kd.html(battle.ally, prog(battle.ally.id).stage)}</div><div class="foe ${battle.fresh ? 'enter' : ''}">${K.monster(hp, battle.n)}<div class="foe-name">もやもや</div>${K.gauge(battle.hp, battle.max)}</div>${prompt}</div>`);
  battle.fresh = false;
  wireSpeak(q);
  if (!reverse) audio.play(w.id, w.headword);
  const opts = shuffle([w, ...ds]).map((x) => ({ id: x.id, html: reverse ? `<span class="en">${esc(x.headword)}</span>` : ruby(x.jaMeaning.split('、').slice(0, 2).join('、')) }));
  const r = await choose(q, opts, w.id);
  if (r.correct) {
    battle.hp = Math.max(0, battle.hp - 1);
    const foe = q.querySelector('.foe');
    foe.classList.add('hit');
    K.setGauge(foe.querySelector('.hp'), battle.hp, battle.max);
  }
  await feedback(q, w, r, { battle: true });
  if (battle.hp === 0) {
    if (stage.isConnected) await fx.monsterCleared(battle.n);
    battle.hp = battle.max;
    battle.n++;
    battle.ally = null;
    battle.fresh = true;   // つぎの相手は、出てくる動きをつける
  }
  return r;
}

// ---------- あなうめパズル（例文の空所に入る語を4つから。ドラッグでもタップでも） ----------
export async function anaume(stage, w) {
  const p = prog(w.id);
  const sb = sentenceWithBlank(w);
  if (!sb) return imi(stage, w);
  const ds = await distractors(w, 4, p.stage);
  const showJa = p.stage <= 4 && (p.streak || 0) < 2;   // 慣れるまでは訳を出す
  const q = frame(stage, '（　）に 入る ことばは どれ？',
    `<div class="sentence">${esc(sb.before)}<span class="blank" aria-label="空所">　　　　</span>${esc(sb.after)}</div>
     ${showJa ? `<div class="ja">${ruby(sb.ja)}</div>` : ''}`);
  const opts = shuffle([w, ...ds]).map((x) => ({ id: x.id, html: `<span class="en">${esc(x.id === w.id ? sb.form : inflectLike(sb.form, w.headword, x.headword))}</span>` }));
  const pr = choose(q, opts, w.id, { cls: 'chips' });
  enableDrag(q);
  const r = await pr;
  const right = opts.find((o) => o.id === w.id);
  q.querySelector('.blank').innerHTML = right.html;
  q.querySelector('.blank').classList.add('filled');
  if (r.correct) { q.querySelector('.sentence').classList.add('shine'); audio.sfx('snap'); }
  await feedback(q, w, r);
  return r;
}

// 選択肢を空所までドラッグしたら、タップと同じに扱う
function enableDrag(q) {
  const blank = q.querySelector('.blank');
  q.querySelectorAll('.choice').forEach((b) => {
    b.addEventListener('pointerdown', (e) => {
      const sx = e.clientX, sy = e.clientY;
      let ghost = null;
      const move = (ev) => {
        if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 10) {
          ghost = b.cloneNode(true);
          ghost.classList.add('ghost');
          document.body.appendChild(ghost);
        }
        if (ghost) { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; }
      };
      const up = (ev) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        if (!ghost) return;   // 動かしていなければ普通のタップ
        ghost.remove();
        const r = blank.getBoundingClientRect();
        if (ev.clientX > r.left - 30 && ev.clientX < r.right + 30 && ev.clientY > r.top - 30 && ev.clientY < r.bottom + 30) b.click();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
  });
}

// ---------- ききとりクイズ（音声だけで聞いて、意味をえらぶ。文字は出さない） ----------
export async function kikitori(stage, w) {
  const s = prog(w.id).stage;
  const ds = await distractors(w, 4, s);
  const q = frame(stage, 'よく聞いて、いみを えらんでね',
    `<div class="listen"><button class="big-speak" aria-label="もう一度聞く">🔊</button><div class="plays">あと <b>2</b> 回 聞けるよ</div></div>`);
  let left = 2;
  bgm.quiet(true);   // 聞きとりのじゃまをしない
  const btn = q.querySelector('.big-speak');
  const playOnce = () => {
    if (left <= 0) return;
    left--;
    q.querySelector('.plays b').textContent = left;
    if (left === 0) btn.disabled = true;
    audio.play(w.id, w.headword);
  };
  btn.addEventListener('click', playOnce);
  playOnce();
  const opts = shuffle([w, ...ds]).map((x) => ({ id: x.id, html: ruby(x.jaMeaning.split('、')[0]) }));
  const r = await choose(q, opts, w.id);
  bgm.quiet(false);
  q.querySelector('.listen').innerHTML = `<div class="prompt">${esc(w.headword)}</div>`;
  await feedback(q, w, r);
  return r;
}

// ---------- 初回診断の1問（英語→意味。わからないボタンつき） ----------
export async function diagnostic(stage, w, i, n) {
  const ds = await distractors(w, 4, 0);
  const q = frame(stage, `ちからだめし ${i + 1} / ${n}`,
    `<div class="bar"><i style="width:${(i / n) * 100}%"></i></div><div class="prompt">${esc(w.headword)} ${speakBtn(w.id, w.headword)}</div>`);
  wireSpeak(q);
  const opts = shuffle([w, ...ds]).map((x) => ({ id: x.id, html: ruby(x.jaMeaning.split('、')[0]) }));
  opts.push({ id: '_dk', html: 'わからない' });
  const r = await choose(q, opts, w.id, { cls: 'diag' });
  await sleep(350);
  return r;
}
