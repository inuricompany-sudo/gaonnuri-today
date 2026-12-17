#!/usr/bin/env python3
"""방 상태 칩 + 하단 고정 바(채팅|앱스토어 분리 페이지) 패치. 멱등 아님: 원본 기준 1회 실행."""
import pathlib, sys
ROOT = pathlib.Path(__file__).parent
def sub(path, old, new, cnt=1):
    s = path.read_text(encoding="utf-8")
    if old not in s:
        sys.exit(f"NOT FOUND in {path.name}: {old[:120]!r}")
    path.write_text(s.replace(old, new, cnt), encoding="utf-8")

idx = ROOT / "web/index.html"
css = ROOT / "web/appstore.css"
js  = ROOT / "web/appstore.js"
sw  = ROOT / "web/sw.js"

# ---------- index.html: CSS ----------
sub(idx, ".addRoomBtn{margin:8px;",
    """.statusSummary{display:flex;gap:6px;flex-wrap:wrap;padding:10px 12px 2px}
.statusSummary .ss{font-size:11.5px;font-weight:700;border-radius:999px;padding:5px 10px;background:#1c1c1e;color:#c9c9cf}
.statusSummary .ss.working{color:#8ec5ff}.statusSummary .ss.approval{color:#ffd60a}
.statusSummary .ss.done{color:#7ee2a8}.statusSummary .ss.waiting{color:#ffb4ab}
.rstatus{flex-shrink:0;font-size:10.5px;font-weight:700;border-radius:999px;padding:3px 8px;background:#1c1c1e;color:#c9c9cf;white-space:nowrap}
.rstatus.working{background:#12283f;color:#8ec5ff}
.rstatus.approval{background:#332b00;color:#ffd60a}
.rstatus.done{background:#0f2e1d;color:#7ee2a8}
.rstatus.waiting{background:#331714;color:#ffb4ab}
.rstatus.idle{background:#1c1c1e;color:#8e8e93}
.addRoomBtn{margin:8px;""")

# ---------- index.html: markup ----------
sub(idx, """  <div class="panelTop"><span class="pt">방 목록</span><button type="button" onclick="closeRoomsPanel()" aria-label="닫기">✕</button></div>
  <div class="roomList" id="roomsList"></div>
  <button type="button" class="addRoomBtn" onclick="openAdd()">＋ 새 방 만들기</button>
  <!-- 앱(더보기) — 방 선택 화면 안 섹션 (가온누리 앱스토어 4열 아이콘 그리드) -->
  <section class="appsInRooms" id="appsPanel" aria-label="앱(더보기)">
  <div class="apsTop">
    <span class="apsTitle">앱<span class="tabsub">(더보기)</span><span class="tabdot apsDot" id="tabDot" hidden></span></span>""",
"""  <div class="panelTop"><span class="pt" id="roomsPanelTitle">채팅</span><button type="button" onclick="closeRoomsPanel()" aria-label="닫기">✕</button></div>
  <div class="roomsPage" id="roomsPage">
    <div class="statusSummary" id="statusSummary" aria-label="프로젝트 상태 요약"></div>
    <div class="roomList" id="roomsList"></div>
    <button type="button" class="addRoomBtn" onclick="openAdd()">＋ 새 방 만들기</button>
  </div>
  <!-- 앱스토어 — 방 선택 화면과 분리된 페이지 (하단 고정 바로 전환) -->
  <section class="appsInRooms roomsPage" id="appsPanel" aria-label="앱스토어" hidden>
  <div class="apsTop">
    <span class="apsTitle">앱스토어</span>""")

sub(idx, """  <div class="apsSheetBack" id="apsSheetBack" hidden>
    <div class="apsSheet" id="apsSheet" role="dialog" aria-modal="true"></div>
  </div>
  </section>
</div>""",
"""  <div class="apsSheetBack" id="apsSheetBack" hidden>
    <div class="apsSheet" id="apsSheet" role="dialog" aria-modal="true"></div>
  </div>
  </section>
  <nav class="roomsTabbar" aria-label="채팅·앱스토어 선택">
    <button type="button" class="rtab on" id="rtabChat" onclick="showRoomsPage('chat')">
      <span class="rtabIco">💬<span class="tabdot" id="chatDot" hidden></span></span><span>채팅</span>
    </button>
    <button type="button" class="rtab" id="rtabApps" onclick="showRoomsPage('apps')">
      <span class="rtabIco">🛍️<span class="tabdot" id="tabDot" hidden></span></span><span>앱스토어</span>
    </button>
  </nav>
</div>""")

# ---------- index.html: 상태 판정 + 렌더 ----------
sub(idx, "function renderRooms() {",
"""/* ---------- 프로젝트 상태 판정 (방 선택창) ----------
   백엔드가 status_kind/status_label 을 주면 그걸 쓰고(승인 대기 정확 판정),
   없으면 마지막 글로 판정한다. kind: working|approval|done|waiting|idle */
function roomStatusOf(r) {
  if (r && r.status_label) return { kind: r.status_kind || "working", label: String(r.status_label) };
  var author = String((r && r.last_message_author) || "").trim();
  var text = String((r && r.last_message_text) || "");
  if (!text) return { kind: "idle", label: "대기" };
  var head = text.slice(0, 400);
  if (/승인\\s*(대기|부탁|해\\s*주|요청|필요)/.test(head) && !/승인(됨|완료|받았)/.test(head))
    return { kind: "approval", label: "내 승인 대기" };
  var phase = head.match(/(검수|배포|개발|작업|수정|확인|재검증|빌드|반영|점검)\\s*중/);
  if (phase) return { kind: "working", label: (author ? author + " " : "") + phase[1] + " 중" };
  if (/(착수|시작)(합니다|하겠습니다|했|했습니다)/.test(head) || /진행\\s*중/.test(head))
    return { kind: "working", label: (author ? author + " " : "") + "작업 중" };
  if (/(검수|확인|재검증)\\s*(부탁|요청)/.test(head)) {
    var who = head.match(/@(황PM|최선임|뮤즈|탄야깐|문대리|홍대리)/) ||
              head.match(/(황PM|최선임|뮤즈|탄야깐|문대리|홍대리)\\s*(님)?[^\\n]{0,20}(검수|확인|재검증)\\s*(부탁|요청)/);
    return { kind: "working", label: (who ? who[1] + " " : "") + "검수 대기" };
  }
  if (/(전 항목|모두|배포|반영|수정|작업|검수|확인|처리|완료)[^\\n]{0,20}(완료|PASS|통과|끝났|마쳤)/i.test(head) ||
      /^(완료|확인했습니다|확인했어요)/.test(head.trim()))
    return { kind: "done", label: "완료" };
  var ais = ["뮤즈", "황PM", "최선임", "탄야깐", "문대리", "홍대리"];
  if (author && ais.indexOf(author) < 0) return { kind: "waiting", label: "답변 대기" };
  return { kind: "idle", label: "대기" };
}
function renderStatusSummary() {
  var el = $("statusSummary"); if (!el) return;
  var c = { working: 0, approval: 0, done: 0, waiting: 0 };
  state.rooms.forEach(function (r) { var k = roomStatusOf(r).kind; if (c[k] != null) c[k]++; });
  el.innerHTML =
    '<span class="ss working">🔵 개발 중 ' + c.working + '</span>' +
    '<span class="ss approval">🟡 내 승인 대기 ' + c.approval + '</span>' +
    '<span class="ss done">🟢 완료 ' + c.done + '</span>' +
    (c.waiting ? '<span class="ss waiting">🔴 답변 대기 ' + c.waiting + '</span>' : '');
}
/* 하단 고정 바: 채팅 페이지 ↔ 앱스토어 페이지 전환 (대화창에는 바를 두지 않는다) */
function showRoomsPage(page) {
  var apps = page === "apps";
  var rp = $("roomsPage"), ap = $("appsPanel");
  if (rp) rp.hidden = apps;
  if (ap) ap.hidden = !apps;
  var tc = $("rtabChat"), ta = $("rtabApps");
  if (tc) tc.classList.toggle("on", !apps);
  if (ta) ta.classList.toggle("on", apps);
  var title = $("roomsPanelTitle");
  if (title) title.textContent = apps ? "앱스토어" : "채팅";
  if (apps && window.AIStore && window.AIStore.ensure) window.AIStore.ensure();
}
function renderRooms() {""")

sub(idx, """      const aiBadge = roomAutoAis(r).length ? '<span class="rai">' + esc(roomAutoAis(r).join("·")) + '</span>' : '';""",
"""      const aiBadge = roomAutoAis(r).length ? '<span class="rai">' + esc(roomAutoAis(r).join("·")) + '</span>' : '';
      const st = roomStatusOf(r);
      const stBadge = '<span class="rstatus ' + esc(st.kind) + '">' + esc(st.label) + '</span>';""")
sub(idx, "aiBadge + '</span>' +", "aiBadge + stBadge + '</span>' +")
sub(idx, """    }).join("");
  }
  renderHeader();""",
"""    }).join("");
  }
  renderStatusSummary();
  renderHeader();""")
sub(idx, """function openRoomsPanel() {
  renderRooms();
  $("roomsPanel").hidden = false;
}""",
"""function openRoomsPanel() {
  renderRooms();
  showRoomsPage("chat");
  $("roomsPanel").hidden = false;
}""")

# ---------- appstore.css: 분리 페이지 + 하단 고정 바 ----------
s = css.read_text(encoding="utf-8")
old_tail = s[s.index("/* ---------- 방 선택 화면 안 앱(더보기)"): ] if "방 선택 화면 안 앱(더보기)" in s else None
if old_tail:
    css.write_text(s.replace(old_tail, ""), encoding="utf-8")
css.write_text(css.read_text(encoding="utf-8") + """
/* ---------- 채팅/앱스토어 분리 페이지 + 하단 고정 바 (2026-12-15 김순희 지시) ---------- */
#roomsPanel { overflow: hidden; }
#roomsPanel .panelTop { flex-shrink: 0; }
.roomsPage { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.roomsPage[hidden] { display: none; }
#roomsPage .roomList { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; }
#roomsPage .addRoomBtn { flex-shrink: 0; }
.appsInRooms { margin-top: 0; border-top: 0; padding-bottom: 0; }
.appsInRooms .apsTop { padding-top: 12px; border-bottom: 1px solid #131315; }
.appsInRooms .apsScroll { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; }
.appsInRooms .apsSheetBack { position: fixed; inset: 0; z-index: 75; }
.roomsTabbar {
  flex-shrink: 0; display: flex; background: #0d0d0f;
  border-top: 1px solid #1c1c1e;
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
.rtab {
  flex: 1; height: 56px; border: 0; background: transparent; cursor: pointer;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  color: #8e8e93; font-family: inherit; font-size: 11px; line-height: 1.1;
  -webkit-tap-highlight-color: transparent;
}
.rtab:active { background: #151517; }
.rtab.on { color: #fae100; font-weight: 700; }
.rtabIco { position: relative; font-size: 20px; line-height: 1; }
""", encoding="utf-8")

# ---------- appstore.js: AI 메신저 포함 + 페이지 전환 연동 ----------
sub(js, '    counsel: "💬", store: "🛍️", dococr: "📄", whisper: "🎙️",',
        '    counsel: "💬", store: "🛍️", dococr: "📄", whisper: "🎙️", aimessenger: "💬",')
sub(js, '    store_web: "linear-gradient(145deg,#4dabf7,#1d4e7a)"',
        '    store_web: "linear-gradient(145deg,#4dabf7,#1d4e7a)",\n    aimessenger: "linear-gradient(145deg,#fae100,#8a7a00)"')
sub(js, """  /* 서버·캐시가 모두 안 될 때 보여 줄 최소 목록 (2026-12-14 라이브 확인분) */
  var FALLBACK = [""",
"""  /* AI 메신저 자체도 스토어에 포함한다(2026-12-15 김순희 지시).
     카탈로그에 정식 등록(fileId 포함)되면 그 항목이 우선하고, 없으면 이 항목을 끼워 넣는다.
     네이티브 앱 패키지명은 com.gaonnuri.aimessenger — 설치/최신 판정은 브리지가 한다. */
  var MESSENGER_APP = {
    appId: "aimessenger", name: "AI 메신저", type: "android",
    package: "com.gaonnuri.aimessenger",
    url: "https://inuricompany-sudo.github.io/gaonnuri-today/messenger/",
    version: "1.0",
    releaseNote: "가온누리 AI 메신저. 방 선택창에서 프로젝트 상태(개발 중·승인 대기·완료)를 보고, 하단 바에서 채팅과 앱스토어를 오갑니다."
  };
  function withMessenger(apps) {
    var list = (apps || []).slice();
    var found = list.some(function (a) {
      return a && (a.appId === "aimessenger" || a.appId === "ai-messenger" ||
                   a.package === "com.gaonnuri.aimessenger");
    });
    if (!found) list.unshift(Object.assign({}, MESSENGER_APP));
    return list;
  }

  /* 서버·캐시가 모두 안 될 때 보여 줄 최소 목록 (2026-12-14 라이브 확인분) */
  var FALLBACK = [
    MESSENGER_APP,""")
sub(js, "      state.apps = apps;", "      state.apps = withMessenger(apps);")
sub(js, "        state.apps = c.apps; state.at = c.at; state.source = \"cache\";",
        "        state.apps = withMessenger(c.apps); state.at = c.at; state.source = \"cache\";")
sub(js, '    if (c) { state.apps = c.apps; state.at = c.at; state.source = "cache"; }',
        '    if (c) { state.apps = withMessenger(c.apps); state.at = c.at; state.source = "cache"; }')
# setTab -> 분리 페이지 전환
sub(js, """  /* 예전 showTab 호환: "apps"면 방 선택 화면을 열고 앱 섹션으로 스크롤, "chat"이면 닫는다 */
  function setTab(tab, silent) {
    var rp = $("roomsPanel");
    state.tab = tab === "apps" ? "apps" : "chat";
    if (!rp) return;
    if (tab === "apps") {
      rp.hidden = false;
      ensureCatalog();
      var sec = $("appsPanel");
      if (sec && sec.scrollIntoView) sec.scrollIntoView({ block: "start" });
    } else {
      rp.hidden = true;
      closeSheet();
    }
  }""",
"""  /* 하단 고정 바 전환: "apps"면 앱스토어 페이지, "chat"이면 채팅(방 목록) 페이지.
     페이지 표시는 index.html 의 showRoomsPage 가 맡고, 여기서는 목록만 챙긴다. */
  function setTab(tab, silent) {
    var rp = $("roomsPanel");
    state.tab = tab === "apps" ? "apps" : "chat";
    if (!rp) return;
    rp.hidden = false;
    if (typeof window.showRoomsPage === "function") window.showRoomsPage(state.tab);
    if (state.tab === "apps") { ensureCatalog(); refreshNative(); render(); updateDots(); }
    else closeSheet();
  }""")
sub(js, """  window.AIStore = {
    reload: function () { return loadCatalog(true); },""",
"""  window.AIStore = {
    ensure: function () { ensureCatalog(); refreshNative(); render(); updateDots(); },
    reload: function () { return loadCatalog(true); },""")
sub(js, "             queueItemOf: queueItemOf, queueReady: queueReady, readStoreDevice: readStoreDevice }",
        "             queueItemOf: queueItemOf, queueReady: queueReady, readStoreDevice: readStoreDevice,\n             withMessenger: withMessenger }")

# ---------- sw.js 버전업 ----------
sub(sw, 'const CACHE = "ai-messenger-v21";', 'const CACHE = "ai-messenger-v22";')
print("patched ok")
