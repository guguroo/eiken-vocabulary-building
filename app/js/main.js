// 画面の切りかえと1日の流れ（ホーム → 今日のぼうけん → けっか）
import * as db from './db.js';
import * as srs from './srs.js';
import * as audio from './audio.js';
import * as M from './modes.js';
import * as K from './kotodama.js';
import * as kd from './kd.js';
import * as fx from './fx.js';
import { openParent } from './parent.js';
import { esc, ruby, today, addDays, el, sleep, shuffle } from './util.js';

const app = document.getElementById('app');
const S = srs.state;
let swWaiting = null;
let inRound = false;

// ---------- 起動 ----------
async function boot() {
  registerSW();
  try {
    const res = await fetch('data/words.json');
    const data = await res.json();
    await srs.load(data);
  } catch (e) {
    app.innerHTML = `<div class="screen center"><p>ことばのデータを読みこめませんでした。<br>Wi-Fi につないで、もう一度ひらいてください。</p><p class="small">${esc(e.message)}</p></div>`;
    return;
  }
  await audio.init();
  // 音声は0.8倍速で作ってあるので、「ゆっくり」は0.85（以前の設定値 0.8 も 0.85 にそろえる）
  audio.setRate(S.settings.audioRate < 1 ? 0.85 : 1);
  audio.setSfxVolume(S.settings.sfxVol);
  await M.initImages();
  M.cacheImages();
  if (S.meta.persisted === null && navigator.storage && navigator.storage.persist) {
    try { S.meta.persisted = await navigator.storage.persist(); } catch { S.meta.persisted = false; }
    await srs.saveMeta();
  }
  window.addEventListener('popstate', onBack);
  // ボタンの音（自分の音があるボタンと、おとなの画面はのぞく）
  document.addEventListener('click', (e) => {
    if (e.target.closest('.btn:not(.go), .tab, button.kcard') && !e.target.closest('.parent-screen')) { audio.unlock(); audio.sfx('tap'); }
  });
  // 画面を消したり、ほかのアプリに移ったりしたら音を止める
  document.addEventListener('visibilitychange', () => { if (document.hidden) { audio.stop(); audio.stopSfx(); } });
  if (!S.meta.diagnosticDone) showDiagnosticIntro();
  else showHome();
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const check = () => {
      if (reg.waiting && navigator.serviceWorker.controller) { swWaiting = reg.waiting; if (!inRound) showUpdateBanner(); }
    };
    check();
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw && nw.addEventListener('statechange', () => { if (nw.state === 'installed') check(); });
    });
  }).catch(() => { /* Service Worker なしでも遊べる */ });
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}

function showUpdateBanner() {
  const b = document.querySelector('.update');
  if (b) b.hidden = false;
}

// ---------- 戻るジェスチャー：ぼうけん中は「いちじていし」 ----------
let pauseHandler = null;
function onBack() {
  if (inRound && pauseHandler) { history.pushState({ r: 1 }, ''); pauseHandler(); }
}

// ---------- 初回診断 ----------
function showDiagnosticIntro() {
  app.innerHTML = `<div class="screen center intro">
    <div class="intro-pics">${K.egg()}${K.egg()}${K.egg()}</div>
    <h1>ことだまアイランドへ ようこそ！</h1>
    <p>この島には、<ruby>英語<rt>えいご</rt></ruby>のことばから生まれた「ことだま」がすんでいるよ。<br>さいしょに、どのことばを知っているか <b>ちからだめし</b>（40問）をしよう。</p>
    <p class="small">わからないときは「わからない」をおしてね。あてずっぽうより そのほうが いいよ。</p>
    <button class="btn primary big start">はじめる</button>
    <button class="btn link parent-link">おとなの へや</button></div>`;
  app.querySelector('.start').addEventListener('click', () => { audio.unlock(); runDiagnostic(); });
  app.querySelector('.parent-link').addEventListener('click', () => openParent(app, showDiagnosticIntro));
}

async function runDiagnostic() {
  const ws = srs.diagnosticWords();
  const results = [];
  const stage = stageEl();
  for (let i = 0; i < ws.length; i++) {
    const r = await M.diagnostic(stage, ws[i], i, ws.length);
    results.push({ w: ws[i], correct: r.correct });
    await db.add('answers', { wordId: ws[i].id, mode: 'diagnostic', choiceIds: r.choiceIds, chosenId: r.chosenId, correct: r.correct, ms: r.ms, at: Date.now() });
  }
  await srs.finishDiagnostic(results);
  const known = results.filter((r) => r.correct).length;
  app.innerHTML = `<div class="screen center">
    <h1>ちからだめし おしまい！</h1>
    <p class="big-num">${known} <small>/ ${results.length}</small></p>
    <p>知っていたことばは、ことだまが もう なかまに なっているよ。<br>知らなかったことばは、これから たまごで 出会えるよ。</p>
    <button class="btn primary big go">島へ いこう</button></div>`;
  app.querySelector('.go').addEventListener('click', showHome);
}

// ---------- 基本語チェック（ぼうけんの前に、1日15問まで。1問ごとに記録するので、とちゅうで閉じてもよい） ----------
async function runCheck() {
  const ws = srs.checkWords();
  if (!ws.length) return;
  app.innerHTML = `<div class="screen center">
    <h1>ことばチェック</h1>
    <p>ぼうけんの前に、もう知っている ことばを たしかめよう（${ws.length}問）。<br>知っていた ことばは れんしゅうに 出てこなくなるよ。</p>
    <p class="small">わからないときは「わからない」をおしてね。</p>
    <button class="btn primary big go">はじめる</button></div>`;
  await new Promise((res) => app.querySelector('.go').addEventListener('click', res, { once: true }));
  const stage = stageEl();
  let known = 0;
  for (let i = 0; i < ws.length; i++) {
    const r = await M.diagnostic(stage, ws[i], i, ws.length, 'ことばチェック');
    await db.add('answers', { wordId: ws[i].id, mode: 'check', choiceIds: r.choiceIds, chosenId: r.chosenId, correct: r.correct, ms: r.ms, at: Date.now() });
    if (await srs.recordCheck(ws[i], r) >= 4) known++;
  }
  app.innerHTML = `<div class="screen center">
    <h1>チェック おしまい！</h1>
    <p class="big-num">${known} <small>/ ${ws.length}</small></p>
    <p>すぐに わかった ことばの 数だよ。<br>ほかの ことばは、これから れんしゅうしよう。</p>
    <button class="btn primary big go">ぼうけんへ</button></div>`;
  await new Promise((res) => app.querySelector('.go').addEventListener('click', res, { once: true }));
}

function stageEl() {
  app.innerHTML = '<div class="screen play"><div class="stage"></div></div>';
  return app.querySelector('.stage');
}

// ---------- ホーム（島の地図） ----------
const isOpen = (t) => { const st = srs.islandStats(t); return st.total > 0 && st.s2 / st.total >= 0.7; };

function recommendedIsland() {
  // 出会っていない語が多くて、まだ完成していない島
  let best = 'general', score = -1;
  for (const t of K.ISLAND_ORDER) {
    const st = srs.islandStats(t);
    if (!st.total) continue;
    const left = st.total - st.met;
    if (left > score) { score = left; best = t; }
  }
  return best;
}

async function showHome() {
  inRound = false;
  const sessions = await db.getAll('sessions');
  const todayS = sessions.find((s) => s.date === today());
  const doneToday = todayS && todayS.done;
  const stamps = sessions.filter((s) => s.done).length;
  const h = new Date().getHours();
  const allowed = h >= S.settings.allowedFrom && h < S.settings.allowedTo;
  let island = sessionStorage.getItem('island') || recommendedIsland();
  const week = [...Array(7)].map((_, i) => addDays(today(), i - 6));

  const islands = K.ISLAND_ORDER.map((t) => {
    const st = srs.islandStats(t);
    if (!st.total) return '';
    const open = isOpen(t);
    return `<button class="island ${t === island ? 'sel' : ''} ${open ? 'clear' : ''}" data-t="${t}">
      <span class="i-icon">${K.ISLANDS[t].icon}</span><span class="i-name">${K.ISLANDS[t].name}</span>
      <span class="i-count">${st.met}/${st.total}</span>${open ? '<span class="i-flag">🏁</span>' : ''}</button>`;
  }).join('');

  app.innerHTML = `<div class="screen home">
    <header><div class="title">ことだまアイランド</div>
      <div class="stamps" aria-label="スタンプ">${week.map((d) => `<span class="st ${sessions.find((s) => s.date === d && s.done) ? 'on' : ''}">${d.slice(8)}</span>`).join('')}<span class="st-total">⭐ ${stamps}</span></div>
      <button class="btn small zukan">ずかん</button><button class="btn small parent">おとな</button></header>
    <div class="update" hidden>あたらしい バージョンが あるよ <button class="btn small do-update">こうしん</button></div>
    <div class="map">${islands}</div>
    <footer>${homeBuddies()}${!allowed ? '<div class="msg">いまは おやすみの 時間。また あとでね！</div>'
      : doneToday ? `<div class="msg">きょうの ぼうけんは おわり！ また あした あおうね。</div>
          ${(todayS.extra || 0) < 1 ? '<button class="btn extra">おかわり（ふくしゅう 10問）</button>' : ''}`
      : '<button class="btn primary big go">しゅっぱつ！</button>'}</footer></div>`;

  if (swWaiting) showUpdateBanner();
  app.querySelector('.do-update')?.addEventListener('click', () => swWaiting && swWaiting.postMessage('skipWaiting'));
  app.querySelectorAll('.island').forEach((b) => b.addEventListener('click', () => {
    island = b.dataset.t;
    sessionStorage.setItem('island', island);
    audio.unlock();
    audio.sfx('isle', { level: K.ISLAND_ORDER.indexOf(island) });
    app.querySelectorAll('.island').forEach((x) => x.classList.toggle('sel', x === b));
  }));
  app.querySelector('.go')?.addEventListener('click', async () => {
    audio.unlock();
    audio.sfx('go');
    app.querySelector('.home').classList.add('depart');   // えらんだ島へ近づいてから始める
    await sleep(700);
    await runCheck();
    runAdventure(island, false);
  }, { once: true });
  app.querySelector('.extra')?.addEventListener('click', () => { audio.unlock(); runAdventure(island, true); });
  app.querySelector('.zukan').addEventListener('click', () => showZukan(island));
  app.querySelector('.parent').addEventListener('click', () => openParent(app, showHome));
}

// ホームで跳ねている仲間（出会ったことだまから3びき）
function homeBuddies() {
  const met = shuffle(S.words.filter((w) => srs.prog(w.id).stage >= 1)).slice(0, 3);
  return met.length ? `<div class="home-buddies" aria-hidden="true">${met.map((w) => kd.html(w, srs.prog(w.id).stage)).join('')}</div>` : '';
}

// ---------- 今日のぼうけん ----------
async function runAdventure(island, extraOnly) {
  const plan = await srs.buildSession(island, extraOnly, srs.checkedToday());
  if (!plan.queue.length) {
    app.innerHTML = `<div class="screen center"><p>いまは ふくしゅうする ことばが ないよ。また あしたね！</p><button class="btn primary home-btn">ホームへ</button></div>`;
    app.querySelector('.home-btn').addEventListener('click', showHome);
    return;
  }
  inRound = true;
  history.pushState({ r: 1 }, '');
  const queue = plan.queue;
  const limit = queue.length + plan.news.length + 10;   // 取りかえし（再出題）を入れても、ここまでで終わる
  const sum = { questions: 0, correct: 0, newWords: 0, ms: 0, extraOnly };
  const evolved = [];
  const met = [];
  const retried = new Set();
  const openBefore = K.ISLAND_ORDER.filter(isOpen);
  let evoShown = 0;     // 進化の場面で見せ終わった数
  let walked = 0;       // 道をどこまで進んだか（0〜1）
  M.startRun();
  let quit = false;

  app.innerHTML = `<div class="screen play"><div class="topbar"><button class="btn small pause" aria-label="いちじていし">⏸</button>
    <div class="round"></div><div class="bar"><i></i></div></div><div class="stage"></div></div>`;
  const stage = app.querySelector('.stage');
  const bar = app.querySelector('.bar i');
  const roundEl = app.querySelector('.round');

  const pause = () => new Promise((resolve) => {
    const ov = el(`<div class="overlay"><div class="panel"><h2>いちじていし</h2>
      <button class="btn primary cont">つづける</button><button class="btn snd"></button><button class="btn quit">ホームへ もどる</button></div></div>`);
    const snd = ov.querySelector('.snd');
    const label = () => { snd.textContent = S.settings.sfxVol ? '🔔 こうかおん：あり' : '🔕 こうかおん：なし'; };
    label();
    snd.addEventListener('click', () => {
      S.settings.sfxVol = S.settings.sfxVol ? 0 : 1;
      audio.setSfxVolume(S.settings.sfxVol);
      label();
      srs.saveSettings();
    });
    document.body.appendChild(ov);
    ov.querySelector('.cont').addEventListener('click', () => { ov.remove(); resolve(); });
    ov.querySelector('.quit').addEventListener('click', () => { ov.remove(); quit = true; resolve(); finish(); });
  });
  // 終わり（最後まで解いたときも、とちゅうでホームへ戻ったときも、ここを1回だけ通る）
  let finished = false;
  const finish = async () => {
    if (finished) return;
    finished = true;
    inRound = false;
    pauseHandler = null;
    audio.stop();
    await srs.saveSession({ ...sum, extraOnly, partial: quit });
    await srs.tuneFastMs();
    if (quit) { showHome(); return; }
    await showEvolved();
    // はじめて開いた島だけ祝う（まちがえて70%を下回り、また上がったときは祝わない）
    const seen = new Set([...(S.meta.openedIslands || []), ...openBefore]);
    const opened = K.ISLAND_ORDER.filter((t) => isOpen(t) && !seen.has(t));
    S.meta.openedIslands = [...seen, ...opened];
    await srs.saveMeta();
    for (const t of opened) await fx.islandOpened(t);
    showResult(sum, met, evolved);
  };
  // 姿が変わった（ステージ3・5になった）ことだまの場面。問題の途中では出さず、区切りでまとめて見せる
  const showEvolved = async () => {
    const list = evolved.slice(evoShown).filter((e) => e.stage >= 3);
    evoShown = evolved.length;
    if (list.length) await fx.evolve(list);
  };
  let pausing = null;
  pauseHandler = () => { if (!pausing) pausing = pause().then(() => { pausing = null; }); };
  app.querySelector('.pause').addEventListener('click', pauseHandler);

  let i = 0;
  let answered = 0;
  while (i < queue.length && answered < limit) {
    if (pausing) await pausing;
    if (quit) break;
    const round = Math.floor(answered / 10) + 1;
    roundEl.textContent = `ラウンド ${Math.min(3, round)}`;
    bar.style.width = `${Math.min(100, (answered / Math.max(queue.length, 1)) * 100)}%`;
    const item = queue[i];
    const w = item.w;
    let mode = item.mode;
    if (mode === 'kikitori' && !audio.canPlay(w.id)) mode = 'imi';
    M.run.retry = item.kind === 'retry';
    let r;
    if (mode === 'egg') r = await M.egg(stage, w);
    else if (mode === 'imi') r = await M.imi(stage, w);
    else if (mode === 'imiRev') r = await M.imi(stage, w, true);
    else if (mode === 'anaume') r = await M.anaume(stage, w);
    else r = await M.kikitori(stage, w);
    if (pausing) await pausing;
    if (quit) return;   // 答えている途中でホームへ戻った（この問題は記録しない）
    const rec = await srs.record(w, mode, r);
    answered++;
    sum.questions++;
    if (r.correct) sum.correct++;
    sum.ms += r.ms;
    if (mode === 'egg') {
      sum.newWords++;
      met.push(w);
      srs.insertLater(queue, i + 1, { w, kind: 'check', mode: 'imi' }, 3 + Math.floor(Math.random() * 3));
    } else if (!r.correct && !retried.has(w.id)) {
      retried.add(w.id);
      srs.insertLater(queue, i + 1, { w, kind: 'retry', mode: srs.modeFor(Math.max(1, rec.after)) }, 3 + Math.floor(Math.random() * 3));
    }
    if ([1, 3, 5].some((s) => rec.before < s && rec.after >= s) && mode !== 'egg') evolved.push({ w, from: rec.before, stage: rec.after });
    i++;
    if (answered % 10 === 0 && i < queue.length && answered < limit) {
      await showEvolved();
      if (pausing) await pausing;
      if (quit) return;
      const to = Math.min(0.95, answered / queue.length);
      const buddies = [...new Set(queue.slice(0, i).map((q) => q.w))].slice(-3).map((x) => ({ w: x, stage: Math.max(1, srs.prog(x.id).stage) }));
      await roundBreak(stage, Math.floor(answered / 10), buddies, walked, to);
      walked = to;
    }
  }
  await finish();
}

async function roundBreak(stage, n, buddies, from, to) {
  audio.sfx('fan');
  stage.innerHTML = `<div class="q center break"><div class="q-title">ラウンド ${n} クリア！</div>
    ${fx.road(buddies, from, to)}<p>ひと休みしたら つぎへ いこう</p><button class="btn primary go">つぎの ラウンド</button></div>`;
  fx.burst(stage.querySelector('.q-title'), 14, 160);
  await new Promise((res) => stage.querySelector('.go').addEventListener('click', res, { once: true }));
  audio.sfx('tap');
}

async function showResult(sum, met, evolved) {
  const done = new Set((await db.getAll('sessions')).filter((s) => s.done).map((s) => s.date));
  const week = [...Array(7)].map((_, i) => addDays(today(), i - 6));
  const rate = sum.questions ? Math.round((sum.correct / sum.questions) * 100) : 0;
  app.innerHTML = `<div class="screen result">
    <h1>${sum.extraOnly ? 'おかわり クリア！' : 'きょうの ぼうけん クリア！'}</h1>
    <div class="res-row"><div class="res-box"><b>${sum.questions}</b>問</div><div class="res-box"><b>${rate}</b>% せいかい</div>
      ${sum.extraOnly ? '' : `<div class="res-box stamp">${week.map((d) => `<span class="st ${done.has(d) ? 'on' : ''} ${d === today() ? 'slam' : ''}">${d === today() ? '⭐' : d.slice(8)}</span>`).join('')}</div>`}</div>
    ${met.length ? `<h2>なかまに なった ことだま</h2><div class="cards">${met.map((w) => card(w, 1)).join('')}</div>` : ''}
    ${evolved.length ? `<h2>しんかした ことだま</h2><div class="cards">${evolved.map((e) => card(e.w, e.stage)).join('')}</div>` : ''}
    <div class="res-btns"><button class="btn primary home-btn">おしまい</button></div></div>`;
  audio.sfx(sum.extraOnly ? 'fan' : 'stamp');
  setTimeout(() => fx.burst(app.querySelector('.slam') || app.querySelector('.result h1'), 24, 200), sum.extraOnly ? 0 : 400);
  app.querySelector('.home-btn').addEventListener('click', showHome);
}

function card(w, stage) {
  return `<div class="kcard">${kd.html(w, stage, { still: true })}<div class="k-name">${esc(w.headword)}</div></div>`;
}

// ---------- ことばずかん（見るだけ。復習には数えない） ----------
const arrows = (prev, next) => `<button class="arrow prev" aria-label="${prev}">◀</button><button class="arrow next" aria-label="${next}">▶</button>`;

// 左右のボタンか、指で横にはらうと move(-1) か move(1) を呼ぶ
function sideways(root, move) {
  root.querySelector('.arrow.prev').addEventListener('click', () => move(-1));
  root.querySelector('.arrow.next').addEventListener('click', () => move(1));
  let from = null;
  root.addEventListener('touchstart', (e) => { from = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
  root.addEventListener('touchend', (e) => {
    if (!from) return;
    const x = e.changedTouches[0].clientX - from.clientX, y = e.changedTouches[0].clientY - from.clientY;
    from = null;
    if (Math.abs(x) > 60 && Math.abs(x) > Math.abs(y) * 2) move(x < 0 ? 1 : -1);   // たてのスクロールとまちがえないように
  }, { passive: true });
}
const slide = (dir) => (dir ? (dir > 0 ? 'from-right' : 'from-left') : '');

// 端までいったら、反対の端へつながる。dir は動いてきた向き（-1＝前へ、1＝次へ）
function showZukan(island, dir = 0) {
  const islands = K.ISLAND_ORDER.filter((t) => srs.islandStats(t).total);
  const tabs = islands.map((t) =>
    `<button class="tab ${t === island ? 'sel' : ''}" data-t="${t}">${K.ISLANDS[t].icon}</button>`).join('');
  const ws = S.words.filter((w) => srs.primaryTheme(w) === island).sort((a, b) => a.headword.localeCompare(b.headword));
  const met = ws.filter((w) => srs.prog(w.id).stage >= 1);
  const st = srs.islandStats(island);
  app.innerHTML = `<div class="screen zukan">
    <header><button class="btn small back">← もどる</button><div class="title">${K.ISLANDS[island].name}の ずかん（${st.met}/${st.total}）</div></header>
    <div class="tabs">${tabs}</div>
    <div class="grid ${slide(dir)}">${ws.map((w) => {
      const s = srs.prog(w.id).stage;
      return s >= 1 ? `<button class="kcard" data-id="${w.id}">${kd.html(w, s, { still: true })}<div class="k-name">${esc(w.headword)}</div></button>`
        : `<div class="kcard sil">${kd.html(w, 1, { silhouette: true })}<div class="k-name">？？？</div></div>`;
    }).join('')}</div>${arrows('前の島', '次の島')}</div>`;
  window.scrollTo(0, 0);
  app.querySelector('.back').addEventListener('click', showHome);
  app.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => showZukan(b.dataset.t)));
  app.querySelectorAll('.grid button.kcard').forEach((b) => b.addEventListener('click', () => zukanDetail(met, met.findIndex((w) => w.id === b.dataset.id))));
  sideways(app.querySelector('.zukan'), (d) => showZukan(islands[(islands.indexOf(island) + d + islands.length) % islands.length], d));
}

// list は、その島で出会った語（まだの語はとばす）
function zukanDetail(list, at) {
  const ov = el(`<div class="overlay"><div class="page"></div>${list.length > 1 ? arrows('前の単語', '次の単語') : ''}</div>`);
  const show = (dir) => {
    audio.stop();
    const w = list[at], s = srs.prog(w.id).stage;
    ov.querySelector('.page').innerHTML = `<div class="panel detail ${slide(dir)}">
    <div class="d-top">${kd.html(w, s, { move: 'joy', wait: 200 })}<div><div class="headword">${esc(w.headword)} <button class="speak" data-k="${w.id}">🔊</button></div>
      <div class="ja">${ruby(w.jaMeaning)}</div><div class="small">${ruby(srs.STAGE_NAME[s])}（ステージ ${s}）</div></div><div class="d-count">${at + 1} / ${list.length}</div></div>
    <div class="with-pic">${M.picture(w)}<div class="beside">${w.examples.map((ex) => `<div class="ex">${esc(ex.en)} <button class="speak" data-k="${ex.key}" data-t="${esc(ex.en)}">🔊</button><br><span class="ja">${ruby(ex.ja)}</span></div>`).join('')}</div></div>
    ${w.collocations.length ? `<div class="small">よく いっしょに 使う：${esc(w.collocations.join(' / '))}</div>` : ''}
    <button class="btn primary close">とじる</button></div>`;
    ov.querySelectorAll('.speak').forEach((b) => b.addEventListener('click', () => { audio.unlock(); audio.play(b.dataset.k, b.dataset.t || w.headword); }));
    ov.querySelector('.close').addEventListener('click', () => { audio.stop(); ov.remove(); });
  };
  show(0);
  document.body.appendChild(ov);
  if (list.length > 1) sideways(ov, (d) => { at = (at + d + list.length) % list.length; show(d); });
}

boot();
