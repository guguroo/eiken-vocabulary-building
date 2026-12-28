// ことだまアイランド（仮）の Service Worker。
// アプリ本体と語彙 JSON は先読みし、音声 mp3 は使ったときにキャッシュする。
// 単語の絵は、アプリを開いたあとに modes.js の cacheImages() が IMAGE_CACHE へ入れる。
// VERSION と FILES は app/tools/build.mjs が書きかえる。
<<<<<<< HEAD
const VERSION = '8837c015f7';
=======
const VERSION = 'b0051985ef';
>>>>>>> origin/claude/project-thread-fpw17h
const CACHE = 'kotodama-' + VERSION;
const AUDIO_CACHE = 'kotodama-audio';
const IMAGE_CACHE = 'kotodama-images';
const FILES = [
  './',
  './audio/index.json',
  './data/words.json',
  './fonts/OFL-mochiy-pop-one.txt',
  './fonts/OFL-mplus-rounded.txt',
  './fonts/mochiy-pop-one.woff2',
  './fonts/mplus-rounded-500.woff2',
  './fonts/mplus-rounded-800.woff2',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './images/index.json',
  './index.html',
  './js/audio.js',
  './js/db.js',
  './js/fx.js',
  './js/kd.js',
  './js/kotodama.js',
  './js/main.js',
  './js/modes.js',
  './js/parent.js',
  './js/puppet.js',
  './js/srs.js',
  './js/util.js',
  './kd/food_1.webp',
  './kd/food_2.webp',
  './kd/food_3.webp',
  './kd/free_1.webp',
  './kd/free_2.webp',
  './kd/free_3.webp',
  './kd/general_1.webp',
  './kd/general_2.webp',
  './kd/general_3.webp',
  './kd/health_1.webp',
  './kd/health_2.webp',
  './kd/health_3.webp',
  './kd/home_1.webp',
  './kd/home_2.webp',
  './kd/home_3.webp',
  './kd/nature_1.webp',
  './kd/nature_2.webp',
  './kd/nature_3.webp',
  './kd/people_1.webp',
  './kd/people_2.webp',
  './kd/people_3.webp',
  './kd/rig.json',
  './kd/school_1.webp',
  './kd/school_2.webp',
  './kd/school_3.webp',
  './kd/science_1.webp',
  './kd/science_2.webp',
  './kd/science_3.webp',
  './kd/society_1.webp',
  './kd/society_2.webp',
  './kd/society_3.webp',
  './kd/town_1.webp',
  './kd/town_2.webp',
  './kd/town_3.webp',
  './kd/travel_1.webp',
  './kd/travel_2.webp',
  './kd/travel_3.webp',
  './kd/work_1.webp',
  './kd/work_2.webp',
  './kd/work_3.webp',
  './manifest.webmanifest',
  './style.css',
];

self.addEventListener('install', (event) => {
  // 新しい版はすぐには切りかえない（ラウンド中に画面が変わらないように）。ホームの「更新」ボタンで切りかえる
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('kotodama-') && k !== CACHE && k !== AUDIO_CACHE && k !== IMAGE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.endsWith('.mp3')) {
    event.respondWith(
      // 音声の再生は Range つきで要求され、応答が 206 になってキャッシュできない。URL だけで取り直して全体を保存する。
      // URL の ?v= は音声の中身で決まる。差しかえたら古い版を消してから入れる
      caches.open(AUDIO_CACHE).then((c) => c.match(req.url).then((hit) => hit || fetch(req.url).then((res) => {
        if (res.status === 200) {
          const copy = res.clone();
          event.waitUntil(c.delete(req.url, { ignoreSearch: true }).then(() => c.put(req.url, copy)).catch(() => {}));
        }
        return res;
      })))
    );
    return;
  }
  if (url.pathname.includes('/images/') && url.search) {
    // ?v= まで一致したものだけを使う（差しかえる前の絵を出さない）
    event.respondWith(caches.open(IMAGE_CACHE).then((c) => c.match(req.url)).then((hit) => hit || fetch(req)));
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
