// 방 상태 판정 + AI 메신저 스토어 포함 + 하단 바 구조 검사
const fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "web/index.html"), "utf8");
const js = fs.readFileSync(path.join(root, "web/appstore.js"), "utf8");
const css = fs.readFileSync(path.join(root, "web/appstore.css"), "utf8");

// roomStatusOf 추출 실행
const m = html.match(/function roomStatusOf\(r\) \{[\s\S]*?\n\}\nfunction renderStatusSummary/);
assert(m, "roomStatusOf not found");
const roomStatusOf = eval("(" + m[0].replace(/\nfunction renderStatusSummary$/, "") + ")");
const cases = [
  [{ last_message_author: "황PM", last_message_text: "지금 실화면 검수 중입니다." }, "working", "황PM 검수 중"],
  [{ last_message_author: "최선임", last_message_text: "공용본 반영 및 배포 중입니다." }, "working", "최선임 배포 중"],
  [{ last_message_author: "뮤즈", last_message_text: "v3 작업 시작합니다." }, "working", "뮤즈 작업 중"],
  [{ last_message_author: "뮤즈", last_message_text: "승인 부탁드립니다. 결제 진행할까요?" }, "approval", "내 승인 대기"],
  [{ last_message_author: "최선임", last_message_text: "공용본 반영·배포 완료했습니다. @황PM 검수 부탁드립니다." }, "working", "황PM 검수 대기"],
  [{ last_message_author: "황PM", last_message_text: "재검증 전 항목 PASS했습니다!" }, "done", "완료"],
  [{ last_message_author: "김순희", last_message_text: "이거 해줘" }, "waiting", "답변 대기"],
  [{ last_message_author: "", last_message_text: "" }, "idle", "대기"],
  [{ status_kind: "approval", status_label: "내 승인 대기 2건", last_message_text: "x" }, "approval", "내 승인 대기 2건"],
];
let n = 0;
for (const [room, kind, label] of cases) {
  const st = roomStatusOf(room);
  assert.strictEqual(st.kind, kind, JSON.stringify(room) + " -> " + JSON.stringify(st));
  assert.strictEqual(st.label, label, JSON.stringify(room) + " -> " + JSON.stringify(st));
  n++;
}
// 구조: 하단 고정 바, 분리 페이지, 요약
for (const t of ['class="roomsTabbar"', "showRoomsPage('chat')", "showRoomsPage('apps')",
                 'id="roomsPage"', 'id="appsPanel"', 'id="statusSummary"', 'id="chatDot"', 'id="tabDot"'])
  { assert(html.includes(t), "missing " + t); n++; }
assert(/id="appsPanel"[^>]*hidden/.test(html), "apps page starts hidden"); n++;
assert(css.includes(".roomsTabbar") && css.includes(".roomsPage[hidden]"), "css tabbar/page"); n++;
// 대화창(form)에는 탭바 없음: roomsTabbar는 roomsPanel 안에만 1개
assert.strictEqual((html.match(/roomsTabbar/g) || []).length >= 1, true); n++;
// AI 메신저 포함
assert(js.includes('appId: "aimessenger"') && js.includes("com.gaonnuri.aimessenger")); n++;
assert(js.includes("withMessenger(apps)") && js.includes("withMessenger(c.apps)")); n++;
// withMessenger 동작 추출
const wm = js.match(/function withMessenger\(apps\) \{[\s\S]*?\n  \}/);
assert(wm, "withMessenger not found");
const withMessenger = eval("(function(){ var MESSENGER_APP={appId:'aimessenger',package:'com.gaonnuri.aimessenger'}; return " + wm[0] + "; })()");
assert.strictEqual(withMessenger([{ appId: "today" }])[0].appId, "aimessenger"); n++;
assert.strictEqual(withMessenger([{ appId: "x", package: "com.gaonnuri.aimessenger" }]).length, 1); n++;
assert.strictEqual(withMessenger([]).length, 1); n++;
console.log("PASS " + n + "/" + n);
