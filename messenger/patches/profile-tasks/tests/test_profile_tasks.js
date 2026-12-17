// 프로필 클릭 -> 전담 업무 판정 검사 + 기존 기능(방 상태/하단 바) 유지 검사
const fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "web/index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "web/sw.js"), "utf8");
let n = 0;
const ok = (c, msg) => { assert(c, msg); n++; };

// 순수 함수 추출
function extract(name) {
  const m = html.match(new RegExp("function " + name + "\\([\\s\\S]*?\\n\\}\\nfunction "));
  assert(m, name + " not found");
  return m[0].replace(/\nfunction $/, "");
}
const roomAutoAis = (r) => Array.isArray(r.auto_mention_ais) ? r.auto_mention_ais : (r.primary_ai ? [r.primary_ai] : []);
const profileRoomsOf = eval("(function(roomAutoAis){ return " + extract("profileRoomsOf") + "; })")(roomAutoAis);
const profileScanOf = eval("(" + extract("profileScanOf") + ")");

const rooms = [
  { id: "general", name: "전체 소통방", primary_ai: "뮤즈", auto_mention_ais: ["뮤즈", "최선임"], last_message_author: "뮤즈", last_message_ts: 300 },
  { id: "ai-messenger", name: "AI 메신저 개발", primary_ai: "뮤즈", auto_mention_ais: ["뮤즈", "황PM"], last_message_author: "최선임", last_message_ts: 400 },
  { id: "room-muse", name: "뮤즈", primary_ai: "뮤즈", auto_mention_ais: ["뮤즈"], last_message_author: "뮤즈", last_message_ts: 100 },
  { id: "auto", name: "오토클리커", primary_ai: "황PM", auto_mention_ais: ["황PM"], last_message_author: "최선임", last_message_ts: 200 },
  { id: "today", name: "오늘앱", primary_ai: "황PM", auto_mention_ais: ["황PM"], last_message_author: "", last_message_ts: 0 },
];
// 뮤즈: 전담 2 (최근순 ai-messenger>general), 개인 방 마지막
let rows = profileRoomsOf("뮤즈", rooms);
assert.deepStrictEqual(rows.map(x => x.room.id + ":" + x.role),
  ["ai-messenger:전담", "general:전담", "room-muse:개인 방"]); n++;
// 최선임: 함께 맡음(general), 최근 활동(ai-messenger, 오토클리커) — 전담 없어도 보임
rows = profileRoomsOf("최선임", rooms);
assert.deepStrictEqual(rows.map(x => x.room.id + ":" + x.role),
  ["general:함께 맡음", "ai-messenger:최근 활동", "auto:최근 활동"]); n++;
// 황PM: 전담 2 + 함께 맡음 1
rows = profileRoomsOf("황PM", rooms);
assert.deepStrictEqual(rows.map(x => x.role), ["전담", "전담", "함께 맡음"]); n++;
// 없는 사람
assert.strictEqual(profileRoomsOf("홍대리", rooms).length, 0); n++;

// 승인 대기 / 답변 대기 호출
const byRoom = {
  "ai-messenger": [
    { author: "김순희", summary: "@뮤즈 프로필 클릭해줘", ts: 10 },
    { author: "뮤즈", summary: "작업 중입니다", ts: 20 },
    { author: "김순희", summary: "@뮤즈 이것도 해줘", ts: 30 },
    { author: "뮤즈", summary: "결제 승인 부탁드립니다", ts: 40, needs_approval: true, approved: false },
    { author: "뮤즈", summary: "이미 승인된 건", ts: 50, needs_approval: true, approved: true },
  ],
  "general": [
    { author: "이예찬", summary: "뮤즈 답장 부탁", ts: 60, reply_to_author: "뮤즈" },
  ],
};
let scan = profileScanOf("뮤즈", byRoom);
// 뮤즈 마지막 글(ts50) 뒤 호출만 답변 대기: general 답장 1건 (@뮤즈 ts30은 이후 뮤즈가 답함)
assert.strictEqual(scan.waiting.length, 1); n++;
assert.strictEqual(scan.waiting[0].roomId, "general"); n++;
assert.strictEqual(scan.approvals.length, 1); n++;
scan = profileScanOf("최선임", byRoom);
assert.strictEqual(scan.approvals.length + scan.waiting.length, 0); n++;

// 구조: 프로필 클릭 연결 + 시트
for (const t of ['id="profileBack"', 'id="profileSheet"', "openProfileTasks(this.dataset.profile)",
                 "avatarHtml(m.author, true)", "avatarHtml(p.name, true)", "closeProfileTasks()"])
  ok(html.includes(t), "missing " + t);
// 기존 기능 유지 (방 상태 칩/요약, 하단 바, 앱스토어 분리)
for (const t of ["roomStatusOf", 'id="statusSummary"', 'class="roomsTabbar"', "showRoomsPage('apps')",
                 "startMsgLongPress", "openDrawer()", "albumHtml"])
  ok(html.includes(t), "regression missing " + t);
ok(sw.includes("ai-messenger-v23"), "sw v23");
console.log("PASS " + n + "/" + n);
