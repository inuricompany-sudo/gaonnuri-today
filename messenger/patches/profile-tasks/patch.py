#!/usr/bin/env python3
"""프로필 클릭 -> 전담 업무 시트. 기준본: messenger-room-status-store (sw v22)"""
import pathlib
root = pathlib.Path(__file__).parent
p = root / "web/index.html"
s = p.read_text(encoding="utf-8")
def rep(old, new, cnt=1):
    global s
    assert s.count(old) == cnt, (s.count(old), old[:80])
    s = s.replace(old, new)

# 1) CSS
rep(".row .av.gap{background:transparent!important;visibility:hidden}",
""".row .av.gap{background:transparent!important;visibility:hidden}
button.av{border:0;padding:0;cursor:pointer;font-family:inherit}
button.av:active{opacity:.65}
.row .name button{border:0;background:none;color:inherit;font:inherit;padding:0;cursor:pointer}
.ditem button.av{cursor:pointer}
.ptHead{display:flex;align-items:center;gap:12px;margin-bottom:4px}
.ptHead .av{width:48px;height:48px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:700;color:#0d0d0f;flex-shrink:0}
.ptHead b{font-size:17px}
.ptHead small{display:block;color:#9a9aa1;font-size:12px;margin-top:2px}
.ptSec{font-size:12px;font-weight:700;color:#9a9aa1;margin:16px 0 6px}
.ptRow{display:flex;align-items:flex-start;gap:8px;width:100%;text-align:left;border:0;background:#1f1f22;color:#f2f2f4;border-radius:12px;padding:11px 12px;margin-bottom:6px;cursor:pointer;font-family:inherit}
.ptRow:active{background:#2b2b2e}
.ptRow .tx{flex:1;min-width:0}
.ptRow .tt{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.ptRow b{font-size:14px}
.ptRow small{display:block;color:#9a9aa1;font-size:12px;margin-top:3px;line-height:1.45;word-break:break-word}
.ptRole{font-size:10.5px;font-weight:700;border-radius:999px;padding:3px 8px;background:#2b2b2e;color:#fae100;white-space:nowrap}
.ptEmpty{color:#8e8e93;font-size:13px;padding:8px 2px}
.ptNote{color:#8e8e93;font-size:11.5px;margin-top:12px;line-height:1.5}
#profileSheet{max-height:86vh;overflow-y:auto}""")

# 2) 시트 HTML (서랍 뒤)
rep('<!-- 사진 확대 -->',
"""<!-- 프로필: 전담 업무 -->
<div class="sheet-back" id="profileBack" onclick="if(event.target===this)closeProfileTasks()">
  <div class="sheet" id="profileSheet"></div>
</div>

<!-- 사진 확대 -->""")

# 3) avatarHtml 클릭 가능하게
rep('''function avatarHtml(name) {
  return '<div class="av" style="background:' + avatarColor(name) + '">' + esc(String(name || "?").slice(0, 1)) + '</div>';
}''',
'''function avatarHtml(name, clickable) {
  const inner = esc(String(name || "?").slice(0, 1));
  const bg = ' style="background:' + avatarColor(name) + '"';
  if (clickable && name)
    return '<button type="button" class="av" data-profile="' + esc(name) + '"' + bg +
      ' onclick="openProfileTasks(this.dataset.profile)" aria-label="' + esc(name) + ' 전담 업무 보기" title="' + esc(name) + ' 전담 업무">' + inner + '</button>';
  return '<div class="av"' + bg + '>' + inner + '</div>';
}''')

# 4) 메시지 왼쪽 프로필 + 이름 클릭
rep('const av = o.showProfile ? avatarHtml(m.author) : \'<div class="av gap"></div>\';',
    'const av = o.showProfile ? avatarHtml(m.author, true) : \'<div class="av gap"></div>\';')
rep("""  const name = o.showProfile
    ? '<div class="name">' + esc(m.author) + (isAiName(m.author) ? '<span class="bot">AI</span>' : '') + '</div>'
    : "";""",
"""  const name = o.showProfile
    ? '<div class="name"><button type="button" data-profile="' + esc(m.author) + '" onclick="openProfileTasks(this.dataset.profile)">' + esc(m.author) + '</button>' + (isAiName(m.author) ? '<span class="bot">AI</span>' : '') + '</div>'
    : "";""")

# 5) 서랍 참여자 목록 프로필 클릭
rep("""  const row = (p) => '<div class="ditem">' + avatarHtml(p.name) +""",
    """  const row = (p) => '<div class="ditem">' + avatarHtml(p.name, true) +""")

# 6) 전담 업무 로직: renderStatusSummary 뒤에 삽입
logic = r'''
/* ---------- 프로필 클릭: 현재 전담 업무 ----------
   방 정보(primary_ai·자동 멘션·마지막 글)로 즉시 그리고,
   전 방 최근 글을 한 번 훑어 승인 대기·답변 대기 호출을 채운다. */
let profileScanCache = { ts: 0, byRoom: null };
let profileOpenName = "";
function profileRoomsOf(name, rooms) {
  const out = [];
  (rooms || []).forEach(function (r) {
    const autos = roomAutoAis(r);
    let role = "";
    if (r.name === name && r.primary_ai === name) role = "개인 방";
    else if (r.primary_ai === name) role = "전담";
    else if (autos.indexOf(name) >= 0) role = "함께 맡음";
    else if (r.last_message_author === name) role = "최근 활동";
    if (role) out.push({ room: r, role: role });
  });
  const rank = { "전담": 0, "함께 맡음": 1, "최근 활동": 2, "개인 방": 3 };
  out.sort(function (a, b) {
    return (rank[a.role] - rank[b.role]) ||
      (Number(b.room.last_message_ts || 0) - Number(a.room.last_message_ts || 0));
  });
  return out;
}
function profileScanOf(name, byRoom) {
  /* byRoom: {roomId: [messages]} -> 승인 대기 글, 답변 대기 호출 */
  const approvals = [], waiting = [];
  Object.keys(byRoom || {}).forEach(function (rid) {
    const msgs = byRoom[rid] || [];
    let lastMine = 0;
    msgs.forEach(function (m) { if (m.author === name) lastMine = Math.max(lastMine, Number(m.ts || 0)); });
    msgs.forEach(function (m) {
      const text = String(m.summary || m.text || "");
      if (m.author === name && m.needs_approval && !m.approved)
        approvals.push({ roomId: rid, ts: Number(m.ts || 0), text: text });
      if (m.author !== name && Number(m.ts || 0) > lastMine &&
          (text.indexOf("@" + name) >= 0 || (m.reply_to_author === name)))
        waiting.push({ roomId: rid, ts: Number(m.ts || 0), author: m.author || "", text: text });
    });
  });
  approvals.sort(function (a, b) { return b.ts - a.ts; });
  waiting.sort(function (a, b) { return b.ts - a.ts; });
  return { approvals: approvals, waiting: waiting };
}
function profileRoomName(rid) {
  const r = state.rooms.find(function (x) { return x.id === rid; });
  return r ? r.name : rid;
}
function renderProfileTasks(name, scan, scanning) {
  const el = $("profileSheet"); if (!el) return;
  const rows = profileRoomsOf(name, state.rooms);
  const work = rows.filter(function (x) { return x.role !== "개인 방"; });
  const personal = rows.filter(function (x) { return x.role === "개인 방"; });
  const roomRow = function (x) {
    const r = x.room, st = roomStatusOf(r);
    const last = r.last_message_text
      ? ((r.last_message_author ? r.last_message_author + ": " : "") + String(r.last_message_text).replace(/\s+/g, " ").slice(0, 90))
      : "아직 대화가 없습니다";
    return '<button type="button" class="ptRow" data-room-id="' + esc(r.id) + '" onclick="closeProfileTasks();pickRoom(this.dataset.roomId)">' +
      '<span class="tx"><span class="tt"><b>' + esc(r.name) + '</b>' +
      '<span class="ptRole">' + esc(x.role) + '</span>' +
      '<span class="rstatus ' + esc(st.kind) + '">' + esc(st.label) + '</span></span>' +
      '<small>' + esc(last) + (r.last_message_ts ? ' · ' + esc(fmtRoomTime(r.last_message_ts)) : '') + '</small></span></button>';
  };
  const itemRow = function (it, label) {
    return '<button type="button" class="ptRow" data-room-id="' + esc(it.roomId) + '" onclick="closeProfileTasks();pickRoom(this.dataset.roomId)">' +
      '<span class="tx"><span class="tt"><b>' + esc(profileRoomName(it.roomId)) + '</b>' +
      '<span class="ptRole">' + esc(label) + '</span></span>' +
      '<small>' + esc((it.author ? it.author + ": " : "") + String(it.text || "").replace(/\s+/g, " ").slice(0, 90)) +
      (it.ts ? ' · ' + esc(fmtRoomTime(it.ts)) : '') + '</small></span></button>';
  };
  let h = '<div class="ptHead">' + avatarHtml(name) + '<span><b>' + esc(name) + '</b>' +
    (isAiName(name) ? '<span class="bot">AI</span>' : '') +
    '<small>현재 전담하고 있는 업무</small></span></div>';
  h += '<div class="ptSec">맡고 있는 방 ' + work.length + '개</div>';
  h += work.length ? work.map(roomRow).join("") : '<div class="ptEmpty">전담·함께 맡은 방이 없습니다.</div>';
  if (scan && scan.approvals.length) {
    h += '<div class="ptSec">🟡 내 승인 대기 ' + scan.approvals.length + '건</div>' +
      scan.approvals.slice(0, 5).map(function (it) { return itemRow(it, "승인 대기"); }).join("");
  }
  if (scan && scan.waiting.length) {
    h += '<div class="ptSec">🔴 답변 대기 호출 ' + scan.waiting.length + '건</div>' +
      scan.waiting.slice(0, 5).map(function (it) { return itemRow(it, "답변 대기"); }).join("");
  }
  if (personal.length) h += '<div class="ptSec">개인 방</div>' + personal.map(roomRow).join("");
  h += '<div class="ptNote">' + (scanning
    ? "전 방 최근 글을 확인하는 중입니다… (승인 대기·답변 대기 호출)"
    : "방의 전담·자동 멘션 설정과 각 방 최근 글 기준으로 보여줍니다. 방을 누르면 그 방으로 이동합니다.") + '</div>';
  h += '<div class="row2"><button type="button" class="cancel" onclick="closeProfileTasks()">닫기</button></div>';
  el.innerHTML = h;
}
async function openProfileTasks(name) {
  if (!name) return;
  profileOpenName = name;
  $("profileBack").classList.add("on");
  const fresh = profileScanCache.byRoom && (Date.now() - profileScanCache.ts < 60000);
  if (fresh) { renderProfileTasks(name, profileScanOf(name, profileScanCache.byRoom), false); return; }
  /* 이미 받아 둔 방 글부터 바로 보여주고, 전 방을 훑어 갱신한다 */
  const cached = {};
  Object.keys(state.cache || {}).forEach(function (rid) {
    const c = state.cache[rid];
    if (c && c.messages) cached[rid] = c.messages;
  });
  renderProfileTasks(name, profileScanOf(name, cached), true);
  try {
    const byRoom = {};
    await Promise.all(state.rooms.map(async function (r) {
      try {
        const d = await apiGet({ action: "messages", room: r.id });
        if (d && d.ok && Array.isArray(d.messages)) byRoom[r.id] = d.messages;
      } catch (e) { /* 한 방 실패는 건너뜀 */ }
    }));
    profileScanCache = { ts: Date.now(), byRoom: byRoom };
    if (profileOpenName === name && $("profileBack").classList.contains("on"))
      renderProfileTasks(name, profileScanOf(name, byRoom), false);
  } catch (e) {
    if (profileOpenName === name) renderProfileTasks(name, profileScanOf(name, cached), false);
  }
}
function closeProfileTasks() {
  profileOpenName = "";
  const b = $("profileBack"); if (b) b.classList.remove("on");
}
'''
rep("/* 하단 고정 바: 채팅 페이지 ↔ 앱스토어 페이지 전환 (대화창에는 바를 두지 않는다) */",
    logic + "/* 하단 고정 바: 채팅 페이지 ↔ 앱스토어 페이지 전환 (대화창에는 바를 두지 않는다) */")

p.write_text(s, encoding="utf-8")

sw = root / "web/sw.js"
t = sw.read_text(encoding="utf-8")
assert "ai-messenger-v22" in t
sw.write_text(t.replace("ai-messenger-v22", "ai-messenger-v23"), encoding="utf-8")
print("patched ok")
