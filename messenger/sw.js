/* 가온누리 AI 메신저 서비스 워커
 * - 화면(HTML)은 network-first: 새 배포가 있으면 바로 반영, 오프라인이면 마지막 화면.
 * - 아이콘·manifest 같은 정적 파일만 cache-first.
 * - 대화(스크립트 API)는 바깥 주소라 손대지 않는다(= 항상 네트워크).
 * - PWA 설치 조건(https + manifest + 서비스 워커)을 채우는 역할도 겸한다.
 */
const CACHE = "ai-messenger-v29";
const HTML_KEY = "./index.html";
const SHELL = [
  "./",
  "./index.html",
  "./appstore.css",
  "./appstore.js",
  "./manifest.webmanifest",
  "./icon-180.png",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./icon.svg"
];

const abs = (p) => new URL(p, self.registration.scope).href;

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map(abs)))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // 대화 API 등 바깥 서비스는 손대지 않는다

  const isHTML = req.mode === "navigate" || req.destination === "document" ||
    /\.html?$/i.test(url.pathname) || url.pathname.endsWith("/");
  const isCode = /\.(js|css)$/i.test(url.pathname);

  // 화면·JS·CSS: 네트워크 우선(no-cache), 실패하면 마지막으로 받은 캐시
  if (isHTML || isCode) {
    e.respondWith(
      // no-cache: 브라우저 HTTP 캐시(깃허브 Pages 10분)를 그대로 쓰지 않고 매번 재검증한다
      fetch(req, { cache: "no-cache" })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            const key = isHTML ? abs(HTML_KEY) : req;
            caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(isHTML ? abs(HTML_KEY) : req))
    );
    return;
  }

  // 아이콘·manifest 등 정적 파일: 캐시 우선
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
