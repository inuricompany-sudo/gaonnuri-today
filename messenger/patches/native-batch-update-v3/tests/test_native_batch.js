// 네이티브 일괄 업데이트 웹 로직 단위 테스트 (node tests/test_native_batch.js)
const fs = require("fs"), path = require("path"), assert = require("assert");
let pass = 0;
function ok(name, fn) { fn(); pass++; console.log("PASS", name); }

// 최소 DOM 스텁 — init()은 appsPanel이 없어 바로 반환한다
global.window = global;
global.document = { readyState: "complete", getElementById: () => null, addEventListener: () => {}, querySelectorAll: () => [] };
const lsMap = { sw2_token: "TOK", sw_device: "web-dev-1" };
global.localStorage = {
  getItem: (k) => (k in lsMap ? lsMap[k] : null),
  setItem: (k, v) => { lsMap[k] = String(v); }
};
global.sessionStorage = { getItem: () => null, setItem: () => {} };
global.navigator = {};

const src = fs.readFileSync(path.join(__dirname, "..", "web", "appstore.js"), "utf8");
eval(src);
const S = window.AIStore;
assert(S && S.nativeStatusOf && S.batchQueue, "AIStore 노출 확인");

const widget = { appId: "widget", name: "위젯", type: "android", package: "com.gaonnuri.todaywidget", version: "2.19", fileId: "F1" };
const bgsync = { appId: "bgsync", name: "자동 올림", type: "android", package: "com.gaonnuri.bgsync", version: "1.5", fileId: "F2" };
const callhub = { appId: "callhub", name: "통화통합", type: "android", package: "com.gaonnuri.callhub", version: "1.8.3", fileId: "F3" };
const today = { appId: "today", name: "오늘현황", type: "web", version: "62.4.1" };
S.state.apps = [widget, bgsync, callhub, today];

ok("웹앱(브리지 없음)에서는 web 상태", () => {
  delete window.GaonnuriNative;
  assert.strictEqual(S.nativeStatusOf(widget), "web");
  assert.strictEqual(S.batchQueue().length, 0);
});

let installed = {
  "com.gaonnuri.todaywidget": { installed: true, versionName: "2.18", versionCode: 218 },
  "com.gaonnuri.bgsync": { installed: true, versionName: "1.5", versionCode: 15 },
  "com.gaonnuri.callhub": { installed: false, versionName: "", versionCode: 0 }
};
let lastQueue = null;
window.GaonnuriNative = {
  getInstalledApps: (json) => {
    const pkgs = JSON.parse(json);
    const out = {}; pkgs.forEach(p => { out[p] = installed[p] || { installed: false }; });
    return JSON.stringify(out);
  },
  installApps: (json) => { lastQueue = JSON.parse(json); return JSON.stringify({ ok: true, queued: lastQueue.length }); },
  canInstall: () => "true"
};
S.refreshNative();

ok("설치 구버전 = update / 같은 버전 = latest / 미설치 = not-installed", () => {
  assert.strictEqual(S.nativeStatusOf(widget), "update");
  assert.strictEqual(S.nativeStatusOf(bgsync), "latest");
  assert.strictEqual(S.nativeStatusOf(callhub), "not-installed");
  assert.strictEqual(S.nativeStatusOf(today), null);
});

ok("일괄 큐에는 업데이트 대상만 (미설치·최신·웹 제외)", () => {
  const q = S.batchQueue();
  assert.strictEqual(q.length, 1);
  assert.strictEqual(q[0].package, "com.gaonnuri.todaywidget");
  // v3: 비공개 파일은 Drive 직접 주소가 아니라 STORE_API 중계로 받는다
  assert.strictEqual(q[0].url, "");
  assert(q[0].storeApi.includes("script.google.com"), "storeApi 전달");
  assert.strictEqual(q[0].token, "TOK");
  assert.strictEqual(q[0].device, "web-dev-1");
  assert.strictEqual(q[0].appId, "widget");
  assert.strictEqual(q[0].fileId, "F1");
});

ok("versionCode가 있으면 versionName보다 우선", () => {
  const a = { ...widget, version: "2.18", versionCode: 219 };
  assert.strictEqual(S.nativeStatusOf(a), "update");
  const b = { ...widget, version: "9.9", versionCode: 218 };
  assert.strictEqual(S.nativeStatusOf(b), "latest");
});

ok("설치된 버전이 더 새로우면 newer (다운그레이드 방지)", () => {
  installed["com.gaonnuri.todaywidget"] = { installed: true, versionName: "2.20", versionCode: 220 };
  S.refreshNative();
  assert.strictEqual(S.nativeStatusOf(widget), "newer");
  assert.strictEqual(S.batchQueue().length, 0);
});

ok("apkUrlOf: apkUrl > fileId > .apk url", () => {
  assert.strictEqual(S._test.apkUrlOf({ apkUrl: "https://x/a.apk", fileId: "F" }), "https://x/a.apk");
  assert.strictEqual(S._test.apkUrlOf({ url: "https://x/page" }), "");
  assert.strictEqual(S._test.apkUrlOf({ url: "https://x/a.apk" }), "https://x/a.apk");
});

ok("네이티브 완료 이벤트가 busy를 풀고 상태를 다시 읽는다", () => {
  S.state.nativeBusy = true;
  installed["com.gaonnuri.todaywidget"] = { installed: true, versionName: "2.19", versionCode: 219 };
  window.__gaonnuriNativeEvent(JSON.stringify({ type: "done", message: "완료" }));
  assert.strictEqual(S.state.nativeBusy, false);
  assert.strictEqual(S.nativeStatusOf(widget), "latest");
});

ok("타일 글자: 미설치/업데이트/최신 (황PM FAIL 회귀)", () => {
  installed["com.gaonnuri.todaywidget"] = { installed: true, versionName: "2.18", versionCode: 218 };
  installed["com.gaonnuri.bgsync"] = { installed: true, versionName: "1.5", versionCode: 15 };
  installed["com.gaonnuri.callhub"] = { installed: false, versionName: "", versionCode: 0 };
  S.refreshNative();
  assert.strictEqual(S._test.tileVersionText(callhub), "미설치 · 1.8.3");
  assert.strictEqual(S._test.tileVersionText(widget), "2.18 → 2.19");
  assert.strictEqual(S._test.tileVersionText(bgsync), "1.5 · 최신");
});

ok("updateDots가 네이티브 표시를 덮어쓰지 않음 (황PM FAIL 원인)", () => {
  const vr = { className: "", textContent: "1.8.3" };
  const dot = { hidden: false };
  const tile = {
    getAttribute: (k) => (k === "data-app" ? "callhub" : null),
    querySelector: (sel) => (sel === ".vr" ? vr : dot)
  };
  document.querySelectorAll = () => [tile];
  S.updateDots();
  assert.strictEqual(vr.textContent, "미설치 · 1.8.3");
  document.querySelectorAll = () => [];
});

ok("Kotlin/매니페스트 정적 검사 (컴파일 오류·콜백·queries)", () => {
  const kt = fs.readFileSync(path.join(__dirname, "..", "android/app/src/main/java/com/gaonnuri/aimessenger/MainActivity.kt"), "utf8");
  assert(!kt.includes("setMultiPackage(true)"), "setMultiPackage 인자 없음");
  assert(kt.includes("setMultiPackage()"));
  assert(!kt.includes("($fails개)"), "문자열 템플릿 ${fails}개");
  assert.strictEqual((kt.match(/\$\{fails\}개/g) || []).length, 2);
  assert(kt.includes("InstallTracker.begin(if (multiPackage) 1 else items.size)"), "멀티패키지 콜백 1회");
  const mf = fs.readFileSync(path.join(__dirname, "..", "android/app/src/main/AndroidManifest.xml"), "utf8");
  assert(mf.includes("kr.gaonnuri.gyeryongalert"), "계룡알림 queries");
});

ok("render: 업데이트 있으면 모두 업데이트 배너 표시", () => {
  const els = {};
  ["apsChips","apsGrid","apsBanner","apsFoot","apsMeta","tabDot"].forEach(id => {
    els[id] = { innerHTML: "", textContent: "", hidden: true };
  });
  document.getElementById = (id) => els[id] || null;
  S.render(); S.updateDots();
  assert.strictEqual(els.apsBanner.hidden, false);
  assert(els.apsBanner.innerHTML.includes("모두 업데이트"), els.apsBanner.innerHTML);
  assert(els.apsGrid.innerHTML.includes("미설치 · 1.8.3"), "그리드 미설치 표시");
  document.getElementById = () => null;
});

ok("v3 큐: 직접 apkUrl만 fallback, 토큰 없으면 준비 안 됨", () => {
  const direct = S._test.queueItemOf({ ...widget, apkUrl: "https://x/a.apk" });
  assert.strictEqual(direct.url, "https://x/a.apk");
  assert.strictEqual(S._test.queueReady(direct), true);
  const relay = S._test.queueItemOf(widget);
  assert.strictEqual(S._test.queueReady(relay), true);
  assert.strictEqual(S._test.queueReady({ ...relay, token: "" }), false);
  assert.strictEqual(S._test.queueReady({ ...relay, fileId: "" }), false);
  // device가 없으면 만들어 저장한다
  delete lsMap.sw_device;
  const d = S._test.readStoreDevice();
  assert(d.startsWith("web-") && lsMap.sw_device === d);
});

ok("v3 Kotlin 정적 검사 (STORE_API 청크 중계·리다이렉트·검증)", () => {
  const kt = fs.readFileSync(path.join(__dirname, "..", "android/app/src/main/java/com/gaonnuri/aimessenger/MainActivity.kt"), "utf8");
  assert(kt.includes('put("action", "download")'), "download 액션");
  assert(kt.includes('put("file_id", item.optString("fileId"))'), "file_id 규격");
  assert(kt.includes('put("chunk", chunk.toString())'), "chunk 순차");
  assert(kt.includes("Base64.decode"), "base64 조립");
  assert(kt.includes("text/plain;charset=utf-8"), "Content-Type 규격");
  assert(kt.includes("301, 302, 303, 307, 308"), "302 POST->GET 처리");
  assert(kt.includes('host == "script.google.com"'), "중계 호스트 고정");
  assert(kt.includes("canUseStoreRelay(it) || allowedHost"), "중계 또는 직접 주소만 허용");
  assert(!kt.includes("drive.google.com/uc"), "Drive 직접 다운로드 없음");
});

console.log(`\n${pass}/13 통과`);
