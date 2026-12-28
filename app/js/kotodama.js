// ことだま（仮）の絵を SVG で作る。「テーマごとの体」×「品詞ごとの色」×「ステージごとの進化」の組み合わせ。
// 絵の担当が決まるまでの仮の絵。既存のキャラクターに似せないよう、単純な図形だけで作っている。

export const ISLANDS = {
  school: { name: 'まなびの島', icon: '📘' },
  home: { name: 'おうちの島', icon: '🏠' },
  nature: { name: 'しぜんの島', icon: '🌳' },
  food: { name: 'ごはんの島', icon: '🍙' },
  town: { name: 'まちの島', icon: '🏙️' },
  travel: { name: 'たびの島', icon: '🧭' },
  health: { name: 'げんきの島', icon: '💪' },
  work: { name: 'しごとの島', icon: '🔧' },
  society: { name: 'みんなの島', icon: '🤝' },
  science: { name: 'ふしぎの島', icon: '🔭' },
  free: { name: 'あそびの島', icon: '🎈' },
  people: { name: 'なかまの島', icon: '😊' },
  general: { name: 'ことばの島', icon: '💬' },
};
export const ISLAND_ORDER = ['general', 'school', 'people', 'home', 'town', 'nature', 'free', 'health', 'travel', 'science', 'society', 'work', 'food'];

const POS_COLOR = { noun: ['#ffb74d', '#e65100'], verb: ['#81c784', '#1b5e20'], adjective: ['#64b5f6', '#0d47a1'], adverb: ['#ba68c8', '#4a148c'] };

// 体の形（テーマごと）
const BODY = {
  school: 'M30 70 Q30 30 60 28 Q90 30 90 70 Q90 95 60 95 Q30 95 30 70Z',
  home: 'M28 95 L28 55 L60 28 L92 55 L92 95Z',
  nature: 'M60 22 Q95 40 88 75 Q80 98 60 98 Q40 98 32 75 Q25 40 60 22Z',
  food: 'M25 70 Q25 35 60 35 Q95 35 95 70 Q95 98 60 98 Q25 98 25 70Z',
  town: 'M32 98 L32 40 Q32 30 42 30 L78 30 Q88 30 88 40 L88 98Z',
  travel: 'M60 25 L95 62 L60 99 L25 62Z',
  health: 'M60 30 Q90 18 92 55 Q92 85 60 98 Q28 85 28 55 Q30 18 60 30Z',
  work: 'M30 45 L45 30 L75 30 L90 45 L90 80 L75 97 L45 97 L30 80Z',
  society: 'M22 72 Q22 45 45 40 Q60 22 75 40 Q98 45 98 72 Q98 98 60 98 Q22 98 22 72Z',
  science: 'M60 20 Q100 60 60 100 Q20 60 60 20Z',
  free: 'M60 24 Q96 24 96 60 Q96 96 60 96 Q24 96 24 60 Q24 24 60 24Z',
  people: 'M28 62 Q28 32 60 30 Q92 32 92 62 Q96 98 60 98 Q24 98 28 62Z',
  general: 'M26 66 Q26 30 60 30 Q94 30 94 66 Q94 98 60 98 Q26 98 26 66Z',
};

function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }

export function svg(word, stage = 1, opts = {}) {
  const theme = (word.themes && word.themes[0]) || 'general';
  const [fill, dark] = POS_COLOR[word.pos] || POS_COLOR.noun;
  const h = hash(word.id);
  const body = BODY[theme] || BODY.general;
  const s = Math.max(1, Math.min(5, stage));
  const scale = s >= 5 ? 1 : s >= 3 ? 0.9 : 0.78;
  const eyeY = 58 + (h % 6);
  const sil = opts.silhouette;
  const f = sil ? '#9e9e9e' : fill;
  const d = sil ? '#616161' : dark;
  const extras = [];
  if (s >= 3 && !sil) {
    // ステージ3：耳か角
    extras.push(h % 2
      ? `<path d="M40 38 L34 14 L52 32Z M80 38 L86 14 L68 32Z" fill="${d}"/>`
      : `<circle cx="38" cy="30" r="9" fill="${d}"/><circle cx="82" cy="30" r="9" fill="${d}"/>`);
  }
  if (s >= 5 && !sil) {
    // ステージ5：かんむりと光
    extras.push('<path d="M44 20 L50 6 L60 16 L70 6 L76 20Z" fill="#ffd54f" stroke="#f9a825" stroke-width="2"/>');
    extras.push('<circle cx="60" cy="62" r="52" fill="none" stroke="#fff59d" stroke-width="4" stroke-dasharray="4 8"/>');
  }
  const face = sil ? '<text x="60" y="76" font-size="34" text-anchor="middle" fill="#eeeeee" font-weight="bold">?</text>' : `
    <circle cx="48" cy="${eyeY}" r="${s >= 3 ? 6 : 5}" fill="#212121"/><circle cx="72" cy="${eyeY}" r="${s >= 3 ? 6 : 5}" fill="#212121"/>
    <circle cx="50" cy="${eyeY - 2}" r="2" fill="#fff"/><circle cx="74" cy="${eyeY - 2}" r="2" fill="#fff"/>
    <path d="M52 ${eyeY + 14} Q60 ${eyeY + 20 + (opts.sad ? -8 : 0)} 68 ${eyeY + 14}" stroke="#212121" stroke-width="3" fill="none" stroke-linecap="round"/>
    ${opts.sad ? '' : `<circle cx="40" cy="${eyeY + 10}" r="4" fill="#ff8a80" opacity=".6"/><circle cx="80" cy="${eyeY + 10}" r="4" fill="#ff8a80" opacity=".6"/>`}`;
  return `<svg viewBox="0 0 120 120" class="kd" role="img" aria-label="${sil ? 'まだ会っていないことだま' : word.headword + 'のことだま'}">
    <g transform="translate(60 62) scale(${scale}) translate(-60 -62)">
      ${extras.join('')}
      <path d="${body}" fill="${f}" stroke="${d}" stroke-width="4"/>
      ${face}
    </g></svg>`;
}

// たまご。ひびは3段。svg に c1〜c3 のクラスを付けると、その段までのひびが1本ずつのびて出る（動きは style.css の .ck）
// 3段目で左右がつながり、そこ（SPLIT）で上下に割れる
const SHELL = 'M60 12 Q96 40 94 76 Q90 108 60 108 Q30 108 26 76 Q24 40 60 12Z';
const SPLIT = 'L25 66 L36 58 L45 68 L54 57 L64 67 L74 56 L84 66 L96 59';
const CRACKS = [
  ['M54 57 L64 67 L74 56', 'M54 57 L45 68', 'M54 57 L50 45 L56 36'],
  ['M45 68 L36 58', 'M74 56 L84 66', 'M64 67 L60 80 L67 90', 'M74 56 L81 45 L78 38'],
  ['M36 58 L25 66', 'M84 66 L96 59', 'M45 68 L38 82 L45 94', 'M56 36 L49 27 L52 20', 'M67 90 L62 101', 'M84 66 L81 82 L86 90', 'M36 58 L38 46'],
];
const shellArt = `<path d="${SHELL}" fill="url(#egg-fill)" stroke="#ffb300" stroke-width="4"/>
    <circle cx="46" cy="50" r="7" fill="#ffd97a"/><circle cx="75" cy="80" r="9" fill="#ffd97a"/><circle cx="71" cy="40" r="5" fill="#ffd97a"/><circle cx="42" cy="86" r="5" fill="#ffd97a"/>
    <ellipse cx="43" cy="37" rx="5" ry="11" transform="rotate(28 43 37)" fill="#fff" opacity=".85"/>`;
const eggFill = '<defs><radialGradient id="egg-fill" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#fffdf3"/><stop offset=".6" stop-color="#fff1c9"/><stop offset="1" stop-color="#ffdc94"/></radialGradient></defs>';

export function egg() {
  return `<svg viewBox="0 0 120 120" class="kd egg" aria-hidden="true">${eggFill}${shellArt}
    ${CRACKS.map((ps, i) => `<g class="ck ck${i + 1}">${['leak', 'line'].map((c) => ps.map((d, k) => `<path class="${c}" d="${d}" pathLength="1" style="--d:${k * 45}ms"/>`).join('')).join('')}</g>`).join('')}
    <path class="egg-white" d="${SHELL}" fill="#fffde7"/></svg>`;
}

// 割れたからの上半分と下半分
export function eggHalf(top) {
  const id = top ? 'egg-top' : 'egg-bottom';
  return `<svg viewBox="0 0 120 120" class="kd half ${top ? 'top' : 'bottom'}" aria-hidden="true">${eggFill}
    <clipPath id="${id}"><path d="M0 ${top ? 0 : 120} L0 66 ${SPLIT} L120 59 L120 ${top ? 0 : 120}Z"/></clipPath><g clip-path="url(#${id})">${shellArt}</g></svg>`;
}

// いみバトルの相手（もやもや）。n は何びき目か（色が変わる）
const FOE = [['#7e57c2', '#4527a0'], ['#5c6bc0', '#283593'], ['#8d6e63', '#4e342e'], ['#26a69a', '#00695c']];
export function monster(hpRatio = 1, n = 0) {
  const [fill, line] = FOE[n % FOE.length];
  return `<svg viewBox="0 0 120 120" class="kd monster" aria-label="もやもや">
    <path d="M20 80 Q12 50 34 40 Q40 18 62 24 Q86 14 94 38 Q114 48 104 76 Q108 100 80 98 Q60 108 40 98 Q16 100 20 80Z" fill="${fill}" opacity="${0.45 + 0.55 * hpRatio}" stroke="${line}" stroke-width="4"/>
    <path d="M42 56 L54 62 M78 56 L66 62" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
    <circle cx="48" cy="66" r="5" fill="#fff"/><circle cx="72" cy="66" r="5" fill="#fff"/>
    <path d="M48 84 Q60 78 72 84" stroke="#fff" stroke-width="3" fill="none"/>
  </svg>`;
}

// もやもやのゲージ。枠の中を問題の数（max）で区切り、へったぶんは暗く残す
const hpColor = (r) => (r > 0.6 ? '#8e63d9' : r > 0.3 ? '#fb8c00' : '#e53935');
export function gauge(hp, max) {
  const r = hp / max;
  return `<div class="hp" style="--hp:${r}; --hp-color:${hpColor(r)}"><i class="hp-lost"></i><i class="hp-now"></i>${'<i class="hp-cell"></i>'.repeat(max)}</div>`;
}
export function setGauge(e, hp, max) {
  e.style.setProperty('--hp', hp / max);
  e.style.setProperty('--hp-color', hpColor(hp / max));
}

// もやもやが晴れたときの太陽。のぼってから、目をあけて、にっこり笑う（動きは style.css の .sun）
export function sun() {
  const rays = [...Array(12)].map((_, i) => `<path d="M100 8 L110 36 L90 36Z" transform="rotate(${i * 30} 100 100)"/>`).join('');
  return `<svg viewBox="0 0 200 200" class="sun" aria-hidden="true">
    <g class="sun-rays" fill="#ffb300">${rays}</g>
    <g class="sun-face"><circle cx="100" cy="100" r="58" fill="#ffd54f" stroke="#ffa000" stroke-width="4"/>
      <circle cx="66" cy="112" r="9" fill="#ff8a65" opacity=".7"/><circle cx="134" cy="112" r="9" fill="#ff8a65" opacity=".7"/>
      <g class="sun-eyes" fill="#5d4037"><ellipse cx="80" cy="92" rx="6.5" ry="9"/><ellipse cx="120" cy="92" rx="6.5" ry="9"/><circle cx="82.5" cy="88" r="2.5" fill="#fff"/><circle cx="122.5" cy="88" r="2.5" fill="#fff"/></g>
      <g class="sun-mouth"><path d="M78 110 Q100 116 122 110 Q118 138 100 138 Q82 138 78 110Z" fill="#8d2f23" stroke="#5d4037" stroke-width="3" stroke-linejoin="round"/><path d="M88 131 Q100 122 112 131 Q107 136.5 100 136.5 Q93 136.5 88 131Z" fill="#ff8a80"/></g>
    </g></svg>`;
}
