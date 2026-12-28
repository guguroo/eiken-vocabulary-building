// ことだまの動き。絵のスレッドが作った puppet.js と puppet_kd.js を、そのままつないだもの（主人公 hero の動きもふくむ）。
// 直すときは、もとの2つを差しかえてつなぎ直す。アプリへの組みこみは kd.js。
// 部品に分けた絵を、関節で動かして canvas に描く。座標は元の絵（1024×1024）のまま。
const TAU = Math.PI * 2, D = Math.PI / 180;
const sin = (t, period, phase = 0) => Math.sin(TAU * (t / period + phase));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (v) => { v = clamp(v); return v * v * v * (v * (v * 6 - 15) + 10); }; // 躍度最小の動き（人の腕の速さは、なだらかな山形になる）
// 時刻の並び [[秒, 値], ...] をなめらかにつなぐ
function keys(t, ...k) {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t < k[i][0]) {
    const [a, x] = k[i - 1], [b, y] = k[i];
    return x + (y - x) * ease((t - a) / (b - a));
  }
  return k[k.length - 1][1];
}
const blink = (t) => { const b = t % 3.4; return b > 3.2 ? Math.max(0.06, Math.abs(b - 3.3) / 0.1) : 1; };

// 動き。値は「止まった絵」からの差。r は度、x・y は元の絵の画素。
const MOVES = {
  pot: {
    idle: { loop: 1, f: (t) => ({ body: { y: 3 * sin(t, 2.4), sx: 1 + 0.012 * sin(t, 2.4), sy: 1 - 0.018 * sin(t, 2.4) },
      lid: { y: -3 - 3 * sin(t, 2.4, -0.12), r: 1.2 * sin(t, 4.8) }, armL: { r: 4 * sin(t, 2.4, 0.1) }, armR: { r: -5 * sin(t, 2.4, 0.15) },
      look: { x: 5 * sin(t, 7), y: 2 * sin(t, 5) }, eye: blink(t), steam: 0.35 }) },
    walk: { loop: 1, f: (t) => { const s = sin(t, 0.8), b = Math.abs(s); return { root: { r: 3 * s }, body: { y: -10 * b, sy: 1 + 0.02 * b },
      legL: { r: 24 * s, y: -16 * Math.max(0, -sin(t, 0.8, 0.25)) }, legR: { r: -24 * s, y: -16 * Math.max(0, sin(t, 0.8, 0.25)) },
      armL: { r: -16 * s }, armR: { r: -20 * s }, lid: { y: -4 - 9 * Math.abs(sin(t, 0.8, 0.1)), r: -3 * s }, look: { x: 5 }, eye: blink(t), steam: 0.5, ground: t * 305 }; } },
    joy: { dur: 2.2, f: (t) => { const c = t % 1.1, h = c > 0.2 && c < 0.75 ? Math.sin(Math.PI * (c - 0.2) / 0.55) : 0;
      const q = keys(c, [0, 0], [0.18, 1], [0.28, -0.6], [0.7, -0.3], [0.8, 1], [1.05, 0]);
      return { root: { y: -125 * h, sx: 1 + 0.08 * q, sy: 1 - 0.11 * q }, legL: { r: 20 * h }, legR: { r: -22 * h },
        armL: { r: -38 * keys(c, [0, 0], [0.35, 1], [0.8, -0.3], [1.1, 0]) }, armR: { r: -78 * keys(c, [0, 0.4], [0.35, 1], [0.8, 0.7], [1.1, 0.4]) },
        lid: { y: keys(c, [0, 0], [0.25, -5], [0.52, -78], [0.8, 0], [0.88, -14], [0.98, 0]), r: 14 * h * (t < 1.1 ? 1 : -1) }, happy: 1, mouth: 'open', steam: 1 }; } },
    hit: { dur: 1.5, f: (t) => ({ // 力をためて、くるっと回り、のばしたスプーンで打つ
      root: { x: keys(t, [0, 0], [0.42, 10], [0.62, -78], [0.92, -68], [1.4, 0]), sx: keys(t, [0.4, 1], [0.6, -1], [0.95, -1], [1.18, 1]), y: keys(t, [0.4, 0], [0.5, -40], [0.62, 0], [0.95, 0], [1.06, -24], [1.18, 0]),
        r: keys(t, [0, 0], [0.42, -8], [0.62, 10], [0.95, 7], [1.3, 0]) },
      body: { sy: keys(t, [0, 1], [0.38, 0.93], [0.52, 1.03], [0.7, 0.98], [1.4, 1]) }, armL: { r: keys(t, [0, 0], [0.38, -20], [0.62, -52], [0.95, -46], [1.4, 0]) }, armR: { r: keys(t, [0, 0], [0.4, 18], [0.62, -40], [1.4, 0]) },
      legL: { r: keys(t, [0, 0], [0.62, 18], [0.95, 14], [1.4, 0]) }, legR: { r: keys(t, [0, 0], [0.62, -14], [0.95, -10], [1.4, 0]) },
      lid: { y: keys(t, [0.45, 0], [0.68, -40], [0.95, 0]), r: keys(t, [0.45, 0], [0.68, -12], [0.95, 0]) },
      eye: keys(t, [0, 1], [0.35, 0.94], [0.95, 0.94], [1.2, 1]), angry: keys(t, [0, 0], [0.22, 1], [1.1, 1], [1.35, 0]), look: { x: 9, y: 9 }, mouth: t > 0.45 && t < 1 ? 'open' : 'smile', slash: t > 0.52 && t < 0.86 ? (t - 0.52) / 0.34 : 0 }) },
    sad: { dur: 3.4, f: (t) => { const k = keys(t, [0, 0], [0.4, 1], [3, 1], [3.4, 0]); return { body: { y: 16 * k, sy: 1 - 0.05 * k, sx: 1 + 0.03 * k },
      root: { x: t < 0.4 ? 9 * sin(t, 0.13) : 0 }, armL: { r: -8 * k }, armR: { r: 22 * k }, lid: { r: 4 * k, y: 3 * k }, look: { x: 0, y: 5 * k }, tears: k, mouth: k > 0.5 ? 'sad' : 'smile' }; } },
  },
  // 主人公は骨格で動かす。角度は人の関節の角度（度）
  // 腕: F 肩を前へ上げる / A 肩を横へ上げる / q 上腕を外へひねる / k ひじを曲げる / f 手首
  // 足: r 股（前へ上げると負）/ k ひざを曲げる / f 足首（つま先を上げると負）
  hero: {
    idle: { loop: 1, f: (t) => ({ body: { y: 2.5 * sin(t, 3.2), sy: 1 - 0.008 * sin(t, 3.2), r: 0.5 * sin(t, 6.4) }, head: { r: 1.2 * sin(t, 6.4, 0.1), y: 1.2 * sin(t, 3.2, -0.1) },
      armL: { F: 2 + 1.5 * sin(t, 3.2), A: 14 + sin(t, 3.2), k: 14 }, armR: { F: 1 + 1.5 * sin(t, 3.2, 0.1), A: 12 + sin(t, 3.2), k: 14 }, eye: blink(t + 1) }) },
    walk: { loop: 1, f: heroWalk },
    joy: { dur: 2.2, f: (t) => { const c = t % 1.1, h = c > 0.2 && c < 0.75 ? Math.sin(Math.PI * (c - 0.2) / 0.55) : 0;
      const q = keys(c, [0, 0], [0.18, 1], [0.28, -0.6], [0.7, -0.3], [0.8, 1], [1.05, 0]), a = keys(t, [0.05, 0], [0.42, 1], [1.8, 1], [2.2, 0]), e = keys(t, [0.12, 0], [0.5, 1], [1.75, 1], [2.1, 0]), v = sin(t, 0.55);
      const arm = (d) => ({ F: 2 + 8 * a, A: 13 + (94 + 7 * v) * a, q: 90 * a, k: 14 + (24 - 12 * v) * e, f: d * 8 * sin(t, 0.55, -0.15) * a });
      return { root: { y: -130 * h, sx: 1 + 0.06 * q, sy: 1 - 0.09 * q }, legL: { r: -14 * h, k: 52 * h, f: 8 * h }, legR: { r: -34 * h, k: 40 * h, f: 8 * h }, armL: arm(1), armR: arm(-1),
        head: { r: 3 * sin(t, 1.1) * a }, brow: -7 * a, happy: a > 0.5, mouth: 'open' }; } },
    // 肩から順に動き出し、腕が上を向いてから、ひじから先を左右に回す（上腕のひねりとひじの曲げの組み合わせ）
    wave: { dur: 3.5, f: (t) => { const T0 = 0.72, P = 0.62, T1 = T0 + 3.5 * P, up = (d) => keys(t, [d, 0], [T0 - 0.12 + d, 1], [T1 + d, 1], [3.3 + d, 0]);
      const s = up(0), l = up(0.1), e = up(0.06), b = ease((t - T0 + 0.1) / 0.25) * ease((T1 + 0.05 - t) / 0.25), v = Math.sin(TAU * (t - T0) / P);
      return { body: { r: 1.6 * s, y: 2 * s }, armL: { F: 2 + 146 * s, A: 14 + 48 * keys(t, [0.05, 0], [T0 - 0.2, 1], [T1 + 0.1, 1], [3.4, 0]) + 2 * v * b, q: -30 * e + 40 * v * b, k: 14 + 34 * e + 5 * v * b, f: -12 * Math.cos(TAU * (t - T0) / P - 0.5) * b }, armR: { F: 2 - 4 * s, A: 12 + 3 * s, k: 15 },
        head: { r: 3 * l - 1.2 * v * b }, brow: -6 * s, eye: blink(t + 2), mouth: s > 0.5 ? 'open' : 'smile' }; } },
    cheer: { dur: 2.6, f: (t) => { const a = keys(t, [0, 0], [0.35, 1], [2.15, 1], [2.6, 0]), p = 0.5 - 0.5 * Math.cos(TAU * t / 0.52), d = 0.5 - 0.5 * Math.cos(TAU * (t - 0.05) / 0.52); return { root: { r: 2.5 * a }, body: { y: (6 - 9 * p) * a },
      legL: { r: -4 * a, k: 8 * a * (1 - p), f: -4 * a * (1 - p) }, legR: { r: -4 * a, k: 8 * a * (1 - p), f: -4 * a * (1 - p) },
      armR: { F: 2 + (62 + 62 * p) * a, A: 12 + 46 * a, q: 0, k: 14 + (100 - 78 * d) * a }, armL: { F: 2 - 16 * a, A: 14 + 26 * a, q: -78 * a, k: 14 + 74 * a }, head: { r: 2 * a, y: -4 * p * a }, brow: 4 * a, mouth: a > 0.5 ? 'open' : 'smile' }; } },
    sad: { dur: 3.4, f: (t) => { const k = keys(t, [0, 0], [0.7, 1], [2.9, 1], [3.4, 0]), h = keys(t, [0.1, 0], [0.9, 1], [2.9, 1], [3.4, 0]); return { body: { y: 7 * k, r: 2 * k }, head: { r: 7 * h, y: 8 * h + 1.5 * k * sin(t, 0.5) }, armL: { F: 2 + 9 * k, A: 14 - 8 * k, k: 14 - 5 * k }, armR: { F: 2 + 7 * k, A: 12 - 6 * k, k: 14 - 5 * k },
      brow: -5 * k, browTilt: 16 * k, tears: k, mouth: k > 0.5 ? 'sad' : 'smile' }; } },
  },
};
// 周期のある折れ点を、なめらかな曲線でつなぐ（u は 0〜1）
function cycle(u, p) {
  const n = p.length, at = (i) => { const m = ((i % n) + n) % n; return [p[m][0] + Math.floor(i / n), p[m][1]]; };
  u = ((u % 1) + 1) % 1; let i = n - 1; while (p[i][0] > u) i--;
  const [a, x] = at(i), [b, y] = at(i + 1), [c, w] = at(i - 1), [d, z] = at(i + 2), h = b - a, s = (u - a) / h, m0 = (y - w) / (b - c) * h, m1 = (z - x) / (d - a) * h;
  return (2 * s ** 3 - 3 * s * s + 1) * x + (s ** 3 - 2 * s * s + s) * m0 + (3 * s * s - 2 * s ** 3) * y + (s ** 3 - s * s) * m1;
}
// 歩行1周期の関節の角度。0 = かかとが着く、0.6 = つま先が離れる
const GAIT = {
  hip: [[0, 28], [0.12, 23], [0.3, 5], [0.5, -10], [0.6, -3], [0.75, 22], [0.86, 31]],
  knee: [[0, 5], [0.12, 16], [0.28, 8], [0.4, 5], [0.5, 12], [0.6, 36], [0.72, 60], [0.85, 26], [0.95, 3]],
  ankle: [[0, 0], [0.07, -8], [0.2, 2], [0.45, 10], [0.55, -4], [0.62, -18], [0.74, -4], [0.85, 1]],
};
const BONE = { thigh: 75, shin: 123, sole: 40, toe: 88, heel: 44, T: 0.95 };
function legPose(u) { const h = cycle(u, GAIT.hip), k = cycle(u, GAIT.knee), a = clamp(cycle(u, GAIT.ankle), -15, 12); return { r: -h, k, f: -a }; }
function sole(p) { // 足の裏の かかと・つま先 の位置（股関節から）
  const a = p.r * D, b = a + p.k * D, c = b + p.f * D, x = -Math.sin(a) * BONE.thigh - Math.sin(b) * BONE.shin, y = Math.cos(a) * BONE.thigh + Math.cos(b) * BONE.shin;
  return [-BONE.heel, BONE.toe].map((d) => [x + d * Math.cos(c) - BONE.sole * Math.sin(c), y + d * Math.sin(c) + BONE.sole * Math.cos(c)]);
}
// 骨盤の高さと進む距離は、地面に着いている足から逆に求める。だから足がすべらない
const WALK = (() => {
  const N = 240, low = [], dist = [0], pts = (i) => [...sole(legPose(i / N)), ...sole(legPose(i / N + 0.5))];
  for (let i = 0; i < N; i++) { const p = pts(i), q = pts(i + 1); let m = 0; p.forEach((v, j) => { if (v[1] > p[m][1]) m = j; }); low.push(p[m][1]); dist.push(dist[i] + p[m][0] - q[m][0]); }
  const y = low.map((_, i) => { let s = 0; for (let j = -7; j <= 7; j++) s += low[(i + j + N) % N]; return s / 15; });
  return { N, y, dist };
})();
function heroWalk(t) {
  const u = t / BONE.T, n = Math.floor(u), i = (u - n) * WALK.N, j = Math.floor(i), w = i - j, { N, y, dist } = WALK;
  const by = BONE.thigh + BONE.shin + BONE.sole - (y[j] + (y[(j + 1) % N] - y[j]) * w), c = Math.cos(TAU * (u - 0.03));
  return { side: 1, legL: { ...legPose(u), x: 50, y: by }, legR: { ...legPose(u + 0.5), x: -48, y: by }, body: { y: by - 2, r: 2 + 0.8 * Math.cos(2 * TAU * u) }, head: { r: -1 - 0.8 * Math.cos(2 * TAU * u - 0.6), y: -0.25 * by },
    // 腕は同じ側の足と逆にふれる。前へふるほど、ひじが曲がる
    armL: { F: -2 - 25 * c, A: 11, k: 25 - 15 * c }, armR: { F: -2 + 25 * c, A: 9, k: 25 + 15 * c }, eye: blink(t), ground: n * dist[N] + dist[j] + (dist[j + 1] - dist[j]) * w };
}
const PARTS = ['root', 'body', 'legL', 'legR', 'armL', 'armR', 'lid', 'head', 'look'];
const NUM = { tears: 0, angry: 0, eye: 1, steam: 0, brow: 0, browTilt: 0 };
function mix(a, b, w) { // 動きの切りかえを短くまぜて、つながりをなめらかにする
  const o = { ...b };
  for (const p of PARTS) { o[p] = {}; for (const k of ['x', 'y', 'r', 'k', 'f', 'F', 'A', 'q', 'sx', 'sy']) { const d = k[0] === 's' ? 1 : 0; const u = a[p]?.[k] ?? d, v = b[p]?.[k] ?? d; o[p][k] = u + (v - u) * w; } }
  for (const k in NUM) { const u = a[k] ?? NUM[k], v = b[k] ?? NUM[k]; o[k] = u + (v - u) * w; }
  return o;
}

class Puppet {
  constructor(canvas, kind, parts, images) {
    Object.assign(this, { canvas, kind, parts, images, g: canvas.getContext('2d'), now: 0, name: 'idle', start: 0, prev: null, ground: 0 });
  }
  play(name) { this.prev = this.pose; this.name = name; this.start = this.now; }
  tick(now) {
    this.now = now;
    let m = MOVES[this.kind][this.name], t = now - this.start;
    if (!m.loop && t >= m.dur) { this.play('idle'); m = MOVES[this.kind].idle; t = 0; }
    const w = this.prev ? ease(t / 0.18) : 1;
    this.pose = mix(this.prev ?? {}, m.f(t), w);
    if (w >= 1) this.prev = null;
    if (this.kind === 'hero') this.muscle(now);
    this.draw();
  }
  // 筋肉: 関節は目標の角度へすぐには着かず、力がたまる分だけ遅れ、少し行きすぎて止まる。体の中心ほど速く、先ほどしなる
  muscle(now) {
    const SPEC = [['armL', 'F', 24, 0.85], ['armL', 'A', 24, 0.85], ['armL', 'q', 30, 0.7], ['armL', 'k', 27, 0.75], ['armL', 'f', 20, 0.5], ['armR', 'F', 24, 0.85], ['armR', 'A', 24, 0.85], ['armR', 'q', 30, 0.7], ['armR', 'k', 27, 0.75], ['armR', 'f', 20, 0.5], ['head', 'r', 16, 0.6], ['head', 'y', 20, 0.6]];
    const st = this.state ??= {}, dt = now - (this.last ?? -9); this.last = now;
    for (const [part, key, w, z] of SPEC) {
      const goal = this.pose[part][key], s = st[part + key] ??= { x: goal, v: 0 };
      if (dt > 0.25 || dt < 0) { s.x = goal; s.v = 0; } else for (let i = 0, n = Math.ceil(dt / 0.005); i < n; i++) { s.v += (w * w * (goal - s.x) - 2 * z * w * s.v) * dt / n; s.x += s.v * dt / n; }
      this.pose[part] = { ...this.pose[part], [key]: s.x };
    }
  }
  joint(n, x, y) { if (this.bones) { const m = this.g.getTransform(); this.bones[n] = [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]; } }
  skeleton() {
    const g = this.g, b = this.bones, S = this.canvas.width / 1200; g.setTransform(1, 0, 0, 1, 0, 0);
    const line = (w, c, f) => { g.lineWidth = w * S; g.strokeStyle = c; g.lineCap = g.lineJoin = 'round'; for (const p of f) { g.beginPath(); p.forEach((n, i) => (i ? g.lineTo(...b[n]) : g.moveTo(...b[n]))); g.stroke(); } };
    const L = [['hipL', 'pelvis', 'hipR'], ['pelvis', 'neck', 'head'], ...['L', 'R'].flatMap((s) => [['neck', 'sh' + s, 'el' + s, 'wr' + s, 'ha' + s], ['hip' + s, 'kn' + s, 'an' + s], ['he' + s, 'an' + s, 'to' + s]])];
    line(15, '#2a1208', L); line(9, '#fff', L);
    for (const n in b) { g.beginPath(); g.arc(...b[n], 10 * S, 0, TAU); g.fillStyle = '#ff6a35'; g.fill(); g.lineWidth = 3 * S; g.strokeStyle = '#2a1208'; g.stroke(); }
  }
  // 関節 (px,py) を中心に動かして、続きの描画をする
  at(px, py, m = {}, f) {
    const g = this.g; g.save();
    g.translate(px + (m.x || 0), py + (m.y || 0)); g.rotate((m.r || 0) * D);
    const sx = m.sx ?? 1; g.scale(Math.abs(sx) < 0.12 ? 0.12 : sx, m.sy ?? 1); g.translate(-px, -py); f(); g.restore();
  }
  img(n, m) { const p = this.parts[n], i = this.images[n]; this.at(p.px, p.py, m, () => this.g.drawImage(i, p.x, p.y, p.w, p.h)); }
  stroke(w, f, fill) { const g = this.g; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#3e2416'; g.beginPath(); f(g); if (fill) { g.fillStyle = fill; g.fill(); } g.stroke(); }
  mouth(x, y, s, w, kind) {
    if (kind === 'open') {
      this.stroke(w, (g) => { g.moveTo(x - 38 * s, y - 8 * s); g.quadraticCurveTo(x, y + 4 * s, x + 38 * s, y - 8 * s); g.bezierCurveTo(x + 34 * s, y + 48 * s, x - 34 * s, y + 48 * s, x - 38 * s, y - 8 * s); }, '#8c2f28');
      const g = this.g; g.fillStyle = '#f08a78'; g.beginPath(); g.ellipse(x, y + 25 * s, 16 * s, 7 * s, 0, 0, TAU); g.fill();
    } else if (kind === 'sad') this.stroke(w, (g) => { g.moveTo(x - 28 * s, y + 14 * s); g.quadraticCurveTo(x, y - 12 * s, x + 28 * s, y + 14 * s); });
    else this.stroke(w, (g) => { g.moveTo(x - 38 * s, y); g.quadraticCurveTo(x, y + 34 * s, x + 38 * s, y); });
  }
  // きつい目つき。まぶたを内側へ下げて、太い線で目の上を切る
  glare(x, y, d, a) {
    const g = this.g, o = -66 + 34 * a, i = -66 + 62 * a;
    g.fillStyle = this.rig?.face ?? '#faf3e0'; g.beginPath(); g.moveTo(x - 56 * d, y + o); g.lineTo(x + 56 * d, y + i); g.lineTo(x + 56 * d, y - 62); g.lineTo(x - 56 * d, y - 62); g.fill();
    this.stroke(15, (g) => { g.moveTo(x - 50 * d, y + o); g.lineTo(x + 50 * d, y + i); });
  }
  worry(x, y, d, a) { this.g.globalAlpha = a; this.stroke(10, (g) => { g.moveTo(x - 30 * d, y + 13); g.quadraticCurveTo(x + 4 * d, y + 2, x + 26 * d, y - 13); }); this.g.globalAlpha = 1; }
  // 涙目。目の下に涙がたまってゆれ、ときどき1つぶこぼれる
  tear(x, y, a, b, d, k) {
    const g = this.g, t = this.now, z = a / 40; g.save(); g.globalAlpha = k;
    g.beginPath(); g.ellipse(x, y, a, b, 0, 0, TAU); g.clip();
    g.fillStyle = 'rgba(125,200,250,.82)'; g.beginPath(); g.moveTo(x - a, y + b); for (let i = -10; i <= 10; i++) g.lineTo(x + a * i / 10, y + b * 0.38 + 3 * z * Math.sin(i * 0.7 + t * 7)); g.lineTo(x + a, y + b); g.fill();
    g.fillStyle = '#fff'; const j = 1.5 * z * Math.sin(t * 16);
    for (const [u, v, r] of [[-0.12, -0.25, 11], [0.3, 0.12, 6.5], [-0.3, 0.55, 5]]) { g.beginPath(); g.arc(x + u * a + j, y + v * b, r * z, 0, TAU); g.fill(); }
    g.restore();
    const c = (t / 1.5 + (d > 0 ? 0.45 : 0)) % 1, s = Math.min(1, c * 3) * 13 * z, X = x + d * a * 0.55, Y = y + b * 0.95 + (c > 0.3 ? 150 * z * (c - 0.3) ** 1.6 : 0);
    g.save(); g.globalAlpha = k * (c > 0.85 ? (1 - c) / 0.15 : 1); g.lineWidth = 4 * z; g.strokeStyle = '#3f8fc4'; g.fillStyle = '#8fd6ff'; g.beginPath(); g.moveTo(X, Y - s * 1.5); g.bezierCurveTo(X + s * 1.6, Y + s, X - s * 1.6, Y + s, X, Y - s * 1.5); g.fill(); g.stroke(); g.restore();
  }
  // 腕。肩・ひじの角度から骨の向きを立体で求め、画面に写す。体は右ななめ前（40度）を向いている
  arm(s, m) {
    const g = this.g, L = s === 'L', h = this.parts['hand' + s], F = (m.F || 0) * D, A = (m.A || 0) * D, q = (m.q || 0) * D, k = clamp(m.k || 0, 0, 145) * D;
    const [cF, sF, cA, sA] = [Math.cos(F), Math.sin(F), Math.cos(A), Math.sin(A)], [cq, sq, ck, sk] = [Math.cos(q), Math.sin(q), Math.cos(k), Math.sin(k)];
    // 成分は [上, 前, 外]。u 上腕の向き、v ひじが曲がる向き、n ひねりで向かう向き
    const u = [-cF * cA, sF * cA, sA], v = [sF, cF, 0], n = [cF * sA, -sF * sA, cA], fore = u.map((x, i) => x * ck + sk * (v[i] * cq + n[i] * sq));
    const flat = ([up, fw, lat]) => [0.643 * fw + (L ? -0.766 : 0.766) * lat, -up];
    // 肩は2対1の割合で肩甲骨も回り、腕を上げるほど鎖骨ごと持ち上がる
    const lift = Math.acos(clamp(-u[0], -1, 1)) / D, scap = Math.max(0, lift - 30) / 3 * 0.5 * D, x = (L ? 446 : 600) + (L ? 1 : -1) * 74 * (1 - Math.cos(scap)) + 8 * sF, y = 548 - 74 * Math.sin(scap);
    const z = 1 + 0.26 * ease((lift - 80) / 70), U = 76 * z, W = 66 * z; // 2.5頭身は腕が短いので、上げたときだけ少し長くする
    const [ux, uy] = flat(u), [fx, fy] = flat(fore), ex = x + ux * U, ey = y + uy * U, wx = ex + fx * W, wy = ey + fy * W, b = Math.atan2(-fx, fy), l = Math.max(0.62, Math.hypot(fx, fy));
    const at = (o) => [ex + (wx - ex) * o, ey + (wy - ey) * o], cu = [wx - Math.sin(b) * 8, wy + Math.cos(b) * 8], cd = [wx + Math.sin(b) * 13, wy - Math.cos(b) * 13];
    g.save(); g.translate(wx, wy); g.rotate(b + ((m.f || 0) - (L ? 6 : -6)) * D);
    if (L) { const c = Math.cos(Math.PI * ease((Math.abs(b / D) - 75) / 60)); g.scale(Math.abs(c) < 0.15 ? 0.15 : c, 1); } // 前腕のひねり
    this.joint('ha' + s, 0, 48 * l); g.scale(1, l); g.translate(-h.px, -h.py); g.drawImage(this.images['hand' + s], h.x, h.y, h.w, h.h); g.restore();
    const path = (w, c) => { g.lineWidth = w; g.strokeStyle = c; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.lineTo(...at(0.6)); g.stroke(); };
    path(57, '#3e2416'); path(46, L ? '#53ada9' : '#3f8588');
    const cuff = (w, c, p, r) => { g.lineWidth = w; g.strokeStyle = c; g.lineCap = 'butt'; g.beginPath(); g.moveTo(p[0] - Math.sin(b) * r, p[1] + Math.cos(b) * r); g.lineTo(cd[0] + Math.sin(b) * r, cd[1] - Math.cos(b) * r); g.stroke(); };
    cuff(64, '#3e2416', cu, 0); cuff(53, L ? '#f3e6bf' : '#d9cba5', cu, -5);
    this.joint('sh' + s, x, y); this.joint('el' + s, ex, ey); this.joint('wr' + s, wx, wy);
    this.raised = L && lift > 105;
  }
  leg(s, m, side) { // 太もも → すね → くつ。歩くときは、両足とも進む向きのくつを使う
    const n = side ? 'R' : s, T = this.parts['thigh' + n], S = this.parts['shin' + n], B = this.parts['boot' + n], hx = this.parts['thigh' + s].px, dx = hx - T.px;
    const put = (n, p) => this.g.drawImage(this.images[n], p.x + dx, p.y, p.w, p.h);
    this.at(hx, T.py, m, () => {
      this.at(S.px + dx, 812, { r: m.k }, () => { this.joint('kn' + s, S.px + dx, 812); put('shin' + n, S); this.at(B.px + dx, 935, { r: m.f }, () => { put('boot' + n, B); const d = n === 'L' ? -1 : 1; this.joint('an' + s, B.px + dx, 920); this.joint('to' + s, B.px + dx + 78 * d, 962); this.joint('he' + s, B.px + dx - 36 * d, 962); }); });
      put('thigh' + n, T); this.joint('hip' + s, hx, T.py);
    });
  }
  arc(x, y, a, w) { this.stroke(w, (g) => { g.moveTo(x - a, y + a * 0.35); g.quadraticCurveTo(x, y - a * 0.95, x + a, y + a * 0.35); }); }
  draw() {
    const { g, canvas, pose: p } = this, S = canvas.width / 1200;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); const z = this.kind === 'pot' ? 0.87 : 1; g.setTransform(S * z, 0, 0, S * z, (600 - 512 * z) * S, (1095 - 945 * z) * S);
    const cx = this.kind === 'pot' ? 533 : 520, foot = this.kind === 'pot' ? 945 : 975;
    if (p.ground) { g.fillStyle = 'rgba(40,60,20,.22)'; for (let i = 0; i < 4; i++) { const x = 1150 - ((p.ground + i * 330) % 1320); g.beginPath(); g.ellipse(x, foot + 28, 34, 6, 0, 0, TAU); g.fill(); } }
    const up = clamp(-(p.root.y || 0) / 260);
    g.fillStyle = 'rgba(40,60,20,.24)'; g.beginPath(); g.ellipse(cx + p.root.x, foot - 2, 235 * (1 - up), 24 * (1 - up), 0, 0, TAU); g.fill();
    this.bones = this.xray && this.kind === 'hero' ? {} : null;
    this.at(cx, foot, p.root, () => this[this.kind](p));
    if (this.bones) { g.globalCompositeOperation = 'destination-in'; g.fillStyle = 'rgba(0,0,0,.42)'; g.fillRect(-300, -300, 1800, 1800); g.globalCompositeOperation = 'source-over'; this.skeleton(); }
  }
  pot(p) {
    const g = this.g;
    this.img('legL', p.legL); this.img('legR', p.legR);
    this.at(533, 824, p.body, () => {
      this.img('armR', p.armR); this.img('spoon', p.armL); this.img('body');
      if (p.steam > 0.05) for (let i = 0; i < 3; i++) { const c = (this.now / 1.9 + i / 3) % 1; g.globalAlpha = p.steam * Math.sin(Math.PI * c) * 0.9; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(440 + i * 95 + 16 * Math.sin(c * 6 + i), 290 - 230 * c, 20 + 26 * c, 18 + 22 * c, 0, 0, TAU); g.fill(); g.globalAlpha = 1; }
      this.img('lid', p.lid);
      for (const s of ['L', 'R']) { const e = this.parts['eye' + s];
        if (p.happy) this.arc(e.px, e.py + 6, 36, 11);
        else this.at(e.px, e.py, { sy: p.eye }, () => { this.img('eye' + s); this.img('pupil' + s, p.look); });
        if (p.angry > 0.02) this.glare(e.px, e.py, s === 'L' ? 1 : -1, p.angry);
        if (p.tears > 0.02) { this.tear(e.px, e.py, 40, 44, s === 'L' ? -1 : 1, p.tears); this.worry(e.px, e.py - 74, s === 'L' ? 1 : -1, p.tears); } }
      if (p.happy) { g.fillStyle = 'rgba(255,120,90,.4)'; for (const x of [408, 758]) { g.beginPath(); g.ellipse(x, 556, 26, 14, 0, 0, TAU); g.fill(); } }
      this.mouth(602, 542, 1, 10, p.mouth);
      this.img('armL', p.armL);
    });
    if (p.slash) { g.globalAlpha = 1 - p.slash; g.strokeStyle = '#fff'; g.lineCap = 'round'; for (const [r, w] of [[430, 26], [385, 12]]) { g.lineWidth = w; g.beginPath(); g.arc(300, 632, r - 130, 3.9 - p.slash * 0.8, 4.7 - p.slash * 1.1); g.stroke(); } g.globalAlpha = 1; }
  }
  hero(p) {
    this.at(530, 740, p.body, () => { this.joint('pelvis', 530, 725); this.joint('neck', 530, 508); });
    const by = (l) => (p.side ? l : { ...l, y: (l.y || 0) + p.body.y * 0.5 });
    this.at(530, 740, p.body, () => this.arm('R', p.armR));
    this.leg('R', by(p.legR), p.side); this.leg('L', by(p.legL), p.side);
    this.at(530, 740, p.body, () => {
      this.img('tunic'); this.img('hood');
      const h = this.parts.head;
      this.at(h.px, h.py, p.head, () => {
        this.joint('head', 515, 330); this.img('head');
        for (const s of ['L', 'R']) { const e = this.parts['eye' + s];
          if (p.happy) this.arc(e.px, e.py + 6, s === 'L' ? 28 : 23, 8); else this.img('eye' + s, { sy: p.eye });
          if (p.tears > 0.02) this.tear(e.px, e.py + 3, s === 'L' ? 30 : 24, 34, s === 'L' ? -1 : 1, p.tears);
          this.img('brow' + s, { y: p.brow, r: (s === 'L' ? -1 : 1) * p.browTilt }); }
        this.mouth(552, 417, p.mouth === 'open' ? 0.8 : 0.95, 5.5, p.mouth);
      });
      // 上げた手は髪の手前に出す。肩はえりの下に残す
      const g = this.g; this.arm('L', p.armL); if (!this.raised) { g.save(); g.beginPath(); g.rect(380, 490, 120, 60); g.clip(); this.img('hood'); g.restore(); }
    });
  }
}

// ことだま共通の動き。部品と関節は parts/rig.json。値は「止まった絵」からの差（r は度、x・y は元の絵の画素）。
// 道具を持つ手（画面の左）が armL、あいている手が armR。
// 歩き。d は絵の中で進む向き（1 = 右、-1 = 左。箱の形の子は絵ごと裏返すので -1）
// 足は、後ろへ動くあいだ地面に着け、前へ出すあいだだけ持ち上げる
function kdWalk(t, d) {
  const T = 0.8, s = sin(t, T), up = (q) => Math.max(0, sin(t, T, q)), b = Math.abs(s), leg = (q) => ({ r: -22 * d * sin(t, T, q), y: -20 * up(q + 0.25) });
  return { root: { r: 3 + 1.5 * sin(t, T / 2, 0.1), sx: d }, body: { y: -9 * (1 - b), sy: 1 + 0.02 * (1 - b) }, legL: { ...leg(0), x: 14 }, legR: { ...leg(0.5), x: -14 }, step: d, turn: d,
    armL: { r: 8 * d * s }, armR: { r: -18 * d * s }, lid: { y: -2 - 5 * Math.abs(sin(t, T, 0.1)), r: 1.5 * s }, look: { x: 5 * d }, eye: blink(t), ground: t * 309 };
}
const KD_MOVES = {
  idle: { loop: 1, f: (t) => ({ body: { y: 3 * sin(t, 2.4), sx: 1 + 0.012 * sin(t, 2.4), sy: 1 - 0.018 * sin(t, 2.4) }, lid: { y: -2 - 2 * sin(t, 2.4, -0.12), r: 0.8 * sin(t, 4.8) },
    armL: { r: 3 * sin(t, 2.4, 0.1) }, armR: { r: -5 * sin(t, 2.4, 0.15) }, look: { x: 4 * sin(t, 7), y: 2 * sin(t, 5) }, eye: blink(t) }) },
  walk: { loop: 1, f: (t) => kdWalk(t, 1) },
  joy: { dur: 2.2, f: (t) => { const c = t % 1.1, h = c > 0.2 && c < 0.75 ? Math.sin(Math.PI * (c - 0.2) / 0.55) : 0;
    const q = keys(c, [0, 0], [0.18, 1], [0.28, -0.6], [0.7, -0.3], [0.8, 1], [1.05, 0]);
    return { root: { y: -125 * h, sx: 1 + 0.08 * q, sy: 1 - 0.11 * q }, legL: { r: 20 * h }, legR: { r: -22 * h },
      armL: { r: 26 * keys(c, [0, 0], [0.35, 1], [0.8, -0.3], [1.1, 0]) }, armR: { r: -96 * keys(c, [0, 0.4], [0.35, 1], [0.8, 0.7], [1.1, 0.4]) * keys(t, [0, 0], [0.15, 1], [2, 1], [2.2, 0.4]) },
      lid: { y: keys(c, [0, 0], [0.25, -4], [0.52, -44], [0.8, 0], [0.88, -8], [0.98, 0]), r: 7 * h * (t < 1.1 ? 1 : -1) }, happy: 1, mouth: 'open' }; } },
  hit: { dur: 1.5, f: (t) => ({ // 道具をふりかぶり、くるっと回って、ふりおろす
    root: { x: keys(t, [0, 0], [0.42, 10], [0.62, -78], [0.92, -68], [1.4, 0]), sx: keys(t, [0.4, 1], [0.6, -1], [0.95, -1], [1.18, 1]), y: keys(t, [0.4, 0], [0.5, -40], [0.62, 0], [0.95, 0], [1.06, -24], [1.18, 0]),
      r: keys(t, [0, 0], [0.42, -8], [0.62, 10], [0.95, 7], [1.3, 0]) },
    body: { sy: keys(t, [0, 1], [0.38, 0.93], [0.52, 1.03], [0.7, 0.98], [1.4, 1]) }, armL: { r: keys(t, [0, 0], [0.4, 34], [0.5, 30], [0.66, -46], [0.95, -40], [1.4, 0]) }, armR: { r: keys(t, [0, 0], [0.4, 14], [0.62, -40], [1.4, 0]) },
    legL: { r: keys(t, [0, 0], [0.62, 18], [0.95, 14], [1.4, 0]) }, legR: { r: keys(t, [0, 0], [0.62, -14], [0.95, -10], [1.4, 0]) },
    lid: { y: keys(t, [0.45, 0], [0.68, -20], [0.95, 0]), r: keys(t, [0.45, 0], [0.68, -6], [0.95, 0]) },
    eye: keys(t, [0, 1], [0.35, 0.94], [0.95, 0.94], [1.2, 1]), angry: keys(t, [0, 0], [0.22, 1], [1.1, 1], [1.35, 0]), look: { x: 7, y: 7 }, mouth: t > 0.45 && t < 1 ? 'open' : 'smile', turn: -keys(t, [0.45, 0], [0.62, 1], [0.95, 1], [1.15, 0]), slash: t > 0.52 && t < 0.86 ? (t - 0.52) / 0.34 : 0 }) },
  sad: { dur: 3.4, f: (t) => { const k = keys(t, [0, 0], [0.4, 1], [3, 1], [3.4, 0]); return { body: { y: 16 * k, sy: 1 - 0.05 * k, sx: 1 + 0.03 * k },
    root: { x: t < 0.4 ? 9 * sin(t, 0.13) : 0 }, armL: { r: -14 * k }, armR: { r: 16 * k }, lid: { r: 2.5 * k, y: 2 * k }, look: { x: 0, y: 5 * k }, tears: k, mouth: k > 0.5 ? 'sad' : 'smile' }; } },
};
// 赤ちゃんは、同じ絵を小さくして、足を短く、手を小さく、目を大きくする
const BABY = { size: 0.8, sink: 34, arm: 0.86, eye: 1.12 };
// 右の側面が見えている箱の形の子は、絵を裏返すと右を向く。ほかの子は、顔のあたりだけを横へずらして向きを変える
const KD_BOX = /^(school|home|town|society|work)_/;
const TURN = 0.25; // 体の半分の幅に対して、顔をずらす割合
class Kotodama extends Puppet {
  constructor(canvas, id, rig, images) { super(canvas, KD_BOX.test(id) ? 'kdbox' : 'kd', rig.parts, images); this.rig = rig; this.baby = id.endsWith('_1'); this.big = id.endsWith('_3'); this.side = id.startsWith('food'); }
  draw() {
    const { g, canvas, pose: p, rig: R } = this, S = canvas.width / 1200, z = this.baby ? BABY.size : this.big ? 0.94 : 0.87; // 子ども < 大人
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.setTransform(S * z, 0, 0, S * z, (600 - 520 * z) * S, (1095 - 945 * z) * S);
    const cx = R.cx, foot = R.foot, up = clamp(-(p.root.y || 0) / 260);
    if (p.ground) { g.fillStyle = 'rgba(40,60,20,.22)'; for (let i = 0; i < 4; i++) { const x = 1150 - ((p.ground + i * 330) % 1320); g.beginPath(); g.ellipse(x, foot + 28, 34, 6, 0, 0, TAU); g.fill(); } }
    g.fillStyle = 'rgba(40,60,20,.24)'; g.beginPath(); g.ellipse(cx + p.root.x, foot - 2, 225 * (1 - up), 24 * (1 - up), 0, 0, TAU); g.fill();
    const out = this.big ? 1.4 * Math.min(0, p.root.x || 0) : 0; // 長い道具が画面の外へ出ないように、少し下がって打つ
    this.at(cx, foot, { ...p.root, x: (p.root.x || 0) + out }, () => this.kd(p));
  }
  kd(p) {
    const { g, rig: R, baby: b } = this, B = this.parts.body, arm = (n) => this.img(n, b ? { ...p[n], sx: BABY.arm, sy: BABY.arm } : p[n]);
    if (this.side && p.turn > 0) p.turn = 0; // なべは、はじめから右を向いている
    this.leg('legL', p.legL, p.step); this.leg('legR', p.legR, p.step);
    this.at(B.px, B.py, b ? { ...p.body, y: (p.body.y || 0) + BABY.sink } : p.body, () => {
      arm('armL'); if (!R.front) arm('armR');
      this.body(p.turn || 0, p.step === -1); if (this.parts.lid) this.img('lid', p.lid);
      this.face(p); if (R.front) arm('armR');
    });
    if (p.slash) { const a = this.parts.armL; g.globalAlpha = 1 - p.slash; g.strokeStyle = '#fff'; g.lineCap = 'round'; for (const [r, w] of [[430, 26], [385, 12]]) { g.lineWidth = w; g.beginPath(); g.arc(a.px, a.py, r - 90, 3.9 - p.slash * 0.8, 4.7 - p.slash * 1.1); g.stroke(); } g.globalAlpha = 1; }
  }
  leg(n, m, d) { // 歩くときは、両足のつま先を進む向きにそろえる
    if (!d) return this.img(n, m);
    const e = (q) => (q.x + q.w - q.px) - (q.px - q.x), P = this.parts, best = d * e(P.legL) > d * e(P.legR) ? 'legL' : 'legR', q = P[best], h = P[n], f = d * e(q) < 0 ? -1 : 1;
    this.at(h.px, h.py, m, () => { const g = this.g; g.translate(h.px, h.py); g.scale(f, 1); g.drawImage(this.images[best], q.x - q.px, q.y - q.py, q.w, q.h); });
  }
  // 顔の高さでの体の左右の端と、行ごとの幅。最初に向きを変えるときに1回だけ測る
  shape() {
    if (this.sh) return this.sh;
    const B = this.parts.body, i = this.images.body, w = i.naturalWidth || i.width, h = i.naturalHeight || i.height, c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); const src = x.getImageData(0, 0, w, h), z = w / B.w, E = this.rig.eyes, fx = Math.round(((E[0].x + E[1].x) / 2 - B.x) * z), fy = Math.round((E[0].y - B.y) * z);
    const run = (y) => { let l = fx, r = fx; const a = (q) => src.data[(y * w + q) * 4 + 3] > 120; if (!a(fx)) return null; while (l > 0 && a(l - 1)) l--; while (r < w - 1 && a(r + 1)) r++; return [l, r]; };
    const [L, R] = run(this.rig.row ? Math.round((this.rig.row - B.y) * z) : fy), rows = []; for (let y = 0; y < h; y++) { const q = run(y) || [fx, fx]; rows.push([Math.max(q[0], L - 4), Math.min(q[1], R + 4)]); }
    return (this.sh = { src, w, h, z, fy, H: (R - L) * 0.62, half: (R - L) / 2, rows, turned: {} });
  }
  slide(X, Y, k) { // 絵の点 (X, Y) が横へどれだけずれるか。体の端と、顔から上下に遠いところは動かない
    const s = this.shape(), B = this.parts.body, y = (Y - B.y) * s.z, q = s.rows[clamp(Math.round(y), 0, s.h - 1)], v = Math.abs(y - s.fy) / s.H, u = ((X - B.x) * s.z - (q[0] + q[1]) / 2) / Math.max(1, (q[1] - q[0]) / 2);
    return u * u >= 1 || v >= 1 ? 0 : k * TURN * s.half * (1 - u * u) * (1 - v * v) ** 1.5 / s.z;
  }
  body(k, flipped) {
    const B = this.parts.body, n = Math.round(k * 4);
    if (this.kind === 'kdbox') { if (flipped && this.rig.lamps) { this.img('body'); const [c, y0, y1, w] = this.rig.lamps, g = this.g; g.save(); g.beginPath(); g.rect(c - w, y0, w * 2, y1 - y0); g.clip(); g.translate(2 * c, 0); g.scale(-1, 1); this.img('body'); g.restore(); return; } return this.img('body'); }
    if (!n) return this.img('body');
    const s = this.shape(); let c = s.turned[n];
    if (!c) {
      c = s.turned[n] = document.createElement('canvas'); c.width = s.w; c.height = s.h; const x = c.getContext('2d'), o = x.createImageData(s.w, s.h), a = s.src.data, d = o.data; d.set(a);
      for (let y = 0; y < s.h; y++) {
        const [l, r] = s.rows[y], m = (l + r) / 2, H = (r - l) / 2, v = Math.abs(y - s.fy) / s.H; if (v >= 1 || H < 8) continue; const S = n / 4 * TURN * s.half * (1 - v * v) ** 1.5;
        for (let i = l; i <= r; i++) { let q = i; for (let t = 0; t < 6; t++) { const u = (q - m) / H; q = i - S * (1 - u * u); } q = clamp(q, l, r); const e = Math.floor(q), f = q - e, A = (y * s.w + e) * 4, C = (y * s.w + Math.min(e + 1, r)) * 4, D0 = (y * s.w + i) * 4; for (let j = 0; j < 4; j++) d[D0 + j] = a[A + j] * (1 - f) + a[C + j] * f; }
      }
      x.putImageData(o, 0, 0);
    }
    this.at(B.px, B.py, {}, () => this.g.drawImage(c, B.x, B.y, B.w, B.h));
  }
  // 顔のずれと、奥の目ほど細く見える割合
  turnAt(x, y, k) { if (!k) return [0, 1]; if (this.kind === 'kdbox') return [9 * k, 1]; const n = Math.round(k * 4) / 4, a = this.slide(x - 12, y, n), b = this.slide(x + 12, y, n); return [(a + b) / 2, 1 + (b - a) / 24]; }
  glare(x, y, d, a) { // きつい目つき。まぶたは目の中だけをかくす
    const g = this.g, o = -66 + 34 * a, i = -66 + 62 * a;
    g.save(); g.beginPath(); g.ellipse(x, y, 48.5, 52.5, 0, 0, TAU); g.clip(); g.fillStyle = this.rig.face; g.beginPath(); g.moveTo(x - 56 * d, y + o); g.lineTo(x + 56 * d, y + i); g.lineTo(x + 56 * d, y - 62); g.lineTo(x - 56 * d, y - 62); g.fill(); g.restore();
    this.stroke(14, (g) => { g.moveTo(x - 50 * d, y + o); g.lineTo(x + 50 * d, y + i); });
  }
  oval(x, y, a, b, c) { const g = this.g; g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, TAU); g.fill(); }
  face(p) {
    const { g, rig: R } = this, k = this.baby ? BABY.eye : 1;
    R.eyes.forEach((e0, i) => {
      const [mv, nw] = this.turnAt(e0.x, e0.y, p.turn), e = mv || nw !== 1 ? { ...e0, x: e0.x + mv, px: e0.x + mv + (e0.px - e0.x) * nw, a: e0.a * nw, pa: e0.pa * nw } : e0;
      const d = i ? 1 : -1, a = e.a * k, b = e.b * k, z = e0.a / 46, x = e.x, y = e.y, lx = p.look.x || 0, ly = p.look.y || 0;
      if (p.happy) this.arc(x, y + 6, a * 0.78, 11 * z);
      else this.at(x, y, { sy: p.eye }, () => {
        this.oval(x, y, a, b, '#3e2416'); this.oval(x, y, a - 6.5, b - 6.5, '#fffdf6');
        g.save(); g.beginPath(); g.ellipse(x, y, a - 6, b - 6, 0, 0, TAU); g.clip();
        const X = x + (e.px - x) * k + lx * z, Y = y + (e.py - y) * k + ly * z, u = e.pa * k, v = e.pb * k;
        this.oval(X, Y, u, v, '#3e2416'); this.oval(X + (i ? -0.3 : 0.3) * u, Y - 0.38 * v, 0.3 * u, 0.28 * v, '#fff'); this.oval(X + (i ? 0.32 : -0.32) * u, Y + 0.42 * v, 0.16 * u, 0.13 * v, '#96705a'); g.restore();
      });
      if (p.angry > 0.02) { g.save(); g.translate(x, y); g.scale(a / 46, b / 50); this.glare(0, 0, -d, p.angry); g.restore(); }
      if (p.tears > 0.02) { this.tear(x, y, a - 6, b - 6, d, p.tears); g.save(); g.translate(x, y - b - 18 * z); g.scale(z, z); this.worry(0, 0, -d, p.tears); g.restore(); }
    });
    const [mx0, my, mw] = R.mouth, s = mw / 40, mx = mx0 + this.turnAt(mx0, my, p.turn)[0];
    if (p.happy) for (const e of R.eyes) this.oval(e.x + (e.x > mx ? 0.45 : -0.45) * e.a, e.y + e.b + 16, 24, 13, 'rgba(255,120,90,.38)');
    this.mouth(mx, my, s, 9.5, p.mouth);
  }
}
MOVES.kd = KD_MOVES; MOVES.kdbox = { ...KD_MOVES, walk: { loop: 1, f: (t) => kdWalk(t, -1) }, hit: { ...KD_MOVES.hit, f: (t) => ({ ...KD_MOVES.hit.f(t), turn: 0 }) } }; NUM.turn = 0;
export { Puppet, Kotodama };
