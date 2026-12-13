/* 가온누리 AI 메신저 서비스 워커
 * - 앱 껍데기(HTML·아이콘·manifest)만 캐시하고, 대화(스크립트 API)는 항상 네트워크에서 받는다.
 * - 화면(index.html)은 network-first: 새 배포가 있으면 바로 반영, 오프라인이면 마지막 화면.
 * - PWA 설치 조건(https + manifest + 서비스 워커)을 채우는 역할도 겸한다.
 */
const CACHE = "ai-messenger-v1";
const SHELL = [
  "./",
  "./index.html",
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

  // 화면 이동: 네트워크 우선, 실패하면 마지막 화면
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(abs("./index.html"), copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(abs("./index.html")))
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
