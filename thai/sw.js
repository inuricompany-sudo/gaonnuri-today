/* 태국어 첫걸음 — 오프라인 캐시 (PWA) */
const CACHE = 'thai-learner-v1.1.1';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './data.js',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './fonts/noto-thai.woff2'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // 음성 파일은 Range 요청이 와도 통째로 받아 캐시해 두어 오프라인에서도 재생되게 한다
  if (/\/audio\/[^/]+\.mp3$/.test(url.pathname)) {
    e.respondWith(
      caches.match(url.href, { ignoreVary: true }).then(function (hit) {
        if (hit) return hit;
        return fetch(url.href).then(function (res) {          // Range를 빼고 통째로 요청
          if (res.status === 200) {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) { return c.put(url.href, copy); }).catch(function () { });
          }
          return res;
        }).catch(function () { return Response.error(); });
      })
    );
    return;
  }
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () { });
        return res;
      }).catch(function () { return caches.match('./index.html'); });
    })
  );
});
