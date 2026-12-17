// 패치된 index.html에서 실제 함수들을 뽑아 검증한다.
const fs = require("fs"), assert = require("assert"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "patched", "index.html"), "utf8");
const gs = fs.readFileSync(path.join(__dirname, "..", "patched", "Code.gs"), "utf8");

function extract(name) {
  const i = html.indexOf("function " + name);
  assert(i >= 0, name + " 없음");
  let depth = 0, j = html.indexOf("{", i);
  for (let k = j; k < html.length; k++) {
    if (html[k] === "{") depth++;
    else if (html[k] === "}" && --depth === 0) return html.slice(i, k + 1);
  }
  throw new Error(name + " 추출 실패");
}
let pass = 0;
function ok(label, fn) { fn(); console.log("PASS", label); pass++; }

// --- 가짜 DOM으로 방 목록 흉내 ---
function makeList(n) {
  const rows = [];
  const list = {
    children: rows,
    querySelectorAll: () => rows.slice(),
    insertBefore(row, before) {
      rows.splice(rows.indexOf(row), 1);
      rows.splice(rows.indexOf(before), 0, row);
      relink();
    },
    appendChild(row) {
      rows.splice(rows.indexOf(row), 1); rows.push(row); relink();
    },
    get lastElementChild() { return rows[rows.length - 1]; },
    getBoundingClientRect: () => ({ top: 0, bottom: n * 70 }),
  };
  function relink() { rows.forEach((r, i) => { r.nextSibling = rows[i + 1] || null; }); }
  for (let i = 0; i < n; i++) {
    const row = { id: "r" + i, nextSibling: null,
      getBoundingClientRect() { const idx = rows.indexOf(this); return { top: idx * 70, height: 66 }; } };
    rows.push(row);
  }
  relink();
  return { list, rows, order: () => rows.map(r => r.id).join(",") };
}

let roomDrag = null, currentList = null;
const $ = () => currentList;
eval(extract("placeRoomDrag"));

ok("아래로 한 번에 여러 칸 이동 (r0을 r4 아래로)", () => {
  const { list, rows, order } = makeList(6); currentList = list;
  roomDrag = { row: rows[0] };
  placeRoomDrag(4 * 70 + 60);           // r4 중간보다 아래
  assert.strictEqual(order(), "r1,r2,r3,r4,r0,r5");
});
ok("위로 한 번에 여러 칸 이동 (r5를 r1 위로)", () => {
  const { list, rows, order } = makeList(6); currentList = list;
  roomDrag = { row: rows[5] };
  placeRoomDrag(1 * 70 + 10);           // r1 중간보다 위
  assert.strictEqual(order(), "r0,r5,r1,r2,r3,r4");
});
ok("맨 아래로 이동", () => {
  const { list, rows, order } = makeList(5); currentList = list;
  roomDrag = { row: rows[1] };
  placeRoomDrag(9999);
  assert.strictEqual(order(), "r0,r2,r3,r4,r1");
});
ok("맨 위로 이동", () => {
  const { list, rows, order } = makeList(5); currentList = list;
  roomDrag = { row: rows[3] };
  placeRoomDrag(-50);
  assert.strictEqual(order(), "r3,r0,r1,r2,r4");
});
ok("제자리에서는 순서 유지", () => {
  const { list, rows, order } = makeList(4); currentList = list;
  roomDrag = { row: rows[1] };
  placeRoomDrag(1 * 70 + 33);
  assert.strictEqual(order(), "r0,r1,r2,r3");
});
ok("연속 이동: 잡은 채 위아래로 오가도 따라간다", () => {
  const { list, rows, order } = makeList(6); currentList = list;
  roomDrag = { row: rows[2] };
  placeRoomDrag(5 * 70 + 60);
  assert.strictEqual(order(), "r0,r1,r3,r4,r5,r2");
  placeRoomDrag(0);
  assert.strictEqual(order(), "r2,r0,r1,r3,r4,r5");
});

// --- apiPost 자동 재시도 ---
const API = "https://example.invalid/exec";
let fetchImpl = null;
const fetch = (...a) => fetchImpl(...a);
eval(extract("isTransientPostError"));
const apiPostSrc = (() => {
  const i = html.indexOf("async function apiPost");
  let depth = 0, j = html.indexOf("{", i);
  for (let k = j; k < html.length; k++) {
    if (html[k] === "{") depth++;
    else if (html[k] === "}" && --depth === 0) return html.slice(i, k + 1);
  }
})();
const apiPost = eval("(" + apiPostSrc.replace("async function apiPost", "async function") + ")");
// 재시도 대기(1.5s/3.5s)를 테스트에서만 줄인다
const realSetTimeout = setTimeout;

(async () => {
  global.setTimeout = (fn) => realSetTimeout(fn, 1);
  let calls = 0;
  fetchImpl = async () => { calls++; if (calls < 3) throw new Error("network"); 
    return { text: async () => JSON.stringify({ ok: true }) }; };
  let d = await apiPost({ action: "send", images: [{ image_data: "x" }] });
  assert(d.ok && calls === 3); console.log("PASS 사진 전송: 첫 시도 실패해도 자동 재시도로 성공"); pass++;

  calls = 0;
  fetchImpl = async () => { calls++;
    return { text: async () => JSON.stringify(calls < 2 ? { ok: false, error: "image_save_failed:lock timeout" } : { ok: true }) }; };
  d = await apiPost({ action: "send", images: [{ image_data: "x" }] });
  assert(d.ok && calls === 2); console.log("PASS 서버 일시 오류 응답도 재시도"); pass++;

  calls = 0;
  fetchImpl = async () => { calls++;
    return { text: async () => JSON.stringify({ ok: false, error: "too_many_images" }) }; };
  d = await apiPost({ action: "send", images: [{ image_data: "x" }] });
  assert(!d.ok && calls === 1); console.log("PASS 영구 오류는 재시도하지 않음"); pass++;

  calls = 0;
  fetchImpl = async () => { calls++;
    return { text: async () => JSON.stringify({ ok: true }) }; };
  d = await apiPost({ action: "send", text: "hi" });
  assert(d.ok && calls === 1); console.log("PASS 사진 없는 글은 기존 동작 그대로"); pass++;
  global.setTimeout = realSetTimeout;

  // --- 서버(Code.gs) 정적 확인 ---
  assert(gs.includes("var CODE_VERSION = 20;"));
  assert(gs.includes("prepareSendImages_(body);"));
  const runWrite = gs.slice(gs.indexOf("function runWrite_"));
  assert(runWrite.indexOf("prepareSendImages_") < runWrite.indexOf("waitLock"),
    "사진 저장이 락보다 먼저여야 한다");
  assert(gs.includes("body._dup_message"));
  assert(gs.includes("body._saved_images"));
  console.log("PASS Code.gs: 사진 저장은 락 밖, 중복 사전 확인 포함"); pass++;

  // --- 기존 기능이 빠지지 않았는지 (대표 항목) ---
  for (const keep of ["이전 글 모두 보기", "reorder_rooms", "set_auto_mentions",
                      "appstore.js", "loadAllHistory", "startReply", "openLightbox",
                      "handlePicked", "delete_room", "add_room"]) {
    assert(html.includes(keep), "기존 기능 누락: " + keep);
  }
  console.log("PASS 기존 기능 대표 항목 유지"); pass++;

  console.log(`\n${pass}/${pass} 통과`);
})().catch(e => { console.error("FAIL", e); process.exit(1); });
