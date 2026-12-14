/* ==========================================================================
   appstore.js — 가온누리 AI 메신저 「앱(더보기)」 탭
   --------------------------------------------------------------------------
   · 하단 탭(채팅 | 앱)과 4열 아이콘 그리드 런처, 새 버전 빨간 점 배지를 담당합니다.
   · 앱 목록은 기존 「가온누리 앱스토어」 API v2 의 catalog 액션을 그대로 씁니다.
       - 비밀번호 없이도 공개(일반노출=Y) 앱 목록을 받을 수 있습니다.
       - 같은 주소(gaonnuri-sudo.github.io)의 앱스토어 웹(store-web)에서 로그인해 둔
         토큰(localStorage/sessionStorage 의 sw2_token)이 있으면 그 토큰을 함께 보내
         관리자 전용 앱까지 포함한 전체 목록과 내려받기 파일 ID 를 받습니다.
       - 실패하면 마지막으로 받아 둔 목록 → 내장 기본 목록 순서로 넘어갑니다(빈 화면 없음).
   · 메신저 본체 스크립트는 건드리지 않고, 새로 만든 요소에만 동작을 붙입니다.
   · 이 파일은 index.html 의 </body> 바로 앞에서, 메신저 스크립트 다음에 실행됩니다.
   ========================================================================== */
(function () {
  "use strict";

  /* ---------- 상수 ---------- */
  var STORE_API = "https://script.google.com/macros/s/AKfycbwukThNgnGgpAM-91RqWtvXfcYXHhFOiw1lCjjD79NjhCbfqL0EGpffzVp_iEQd61UFWg/exec";
  var STORE_WEB = "https://inuricompany-sudo.github.io/gaonnuri-today/store-web/";
  var SEEN_KEY = "aimsg_store_seen_v1";     // { appId: { v: "1.5", at: 1797… } }
  var CACHE_KEY = "aimsg_store_cache_v1";   // { at: 1797…, apps: [...] }
  var TAB_KEY = "aimsg_tab_v1";             // 마지막으로 보던 탭 ("chat" | "apps")
  var CACHE_MS = 10 * 60 * 1000;            // 목록 캐시 10분
  var BOOT_DELAY_MS = 2000;                 // 첫 화면(채팅) 뜬 뒤에 목록을 받아 온다

  var TYPE_LABEL = { web: "웹앱", android: "안드로이드", pc: "PC", server: "서버" };
  var TYPE_ORDER = ["web", "android", "pc", "server"];

  /* 앱별 아이콘 — 앱목록 시트/API 에 icon 값이 생기면 그 값을 먼저 씁니다.
     (icon 이 http 로 시작하면 그림, 아니면 글자/이모지 하나) */
  var ICON = {
    today: "📊", widget: "🧩", esign: "✍️", bgsync: "🔄", callhub: "📞",
    payslip: "🧾", gyeryong: "🚨", autoclicker: "🖱️", remote: "🎛️",
    counsel: "💬", store: "🛍️", dococr: "📄", whisper: "🎙️",
    callaction: "📋", store_web: "🌐"
  };

  /* 앱별 아이콘 바탕색 */
  var APP_COLOR = {
    today: "linear-gradient(145deg,#3b5bdb,#1f2f6e)",
    widget: "linear-gradient(145deg,#0ca678,#0b4a37)",
    esign: "linear-gradient(145deg,#7048e8,#3a2472)",
    bgsync: "linear-gradient(145deg,#f59f00,#8a5a00)",
    callhub: "linear-gradient(145deg,#e8590c,#7a2c05)",
    payslip: "linear-gradient(145deg,#1098ad,#0a4a56)",
    gyeryong: "linear-gradient(145deg,#e03131,#6e1414)",
    autoclicker: "linear-gradient(145deg,#495057,#23272b)",
    remote: "linear-gradient(145deg,#5c7cfa,#2b3f8c)",
    counsel: "linear-gradient(145deg,#f06595,#8a2f4c)",
    store: "linear-gradient(145deg,#fae100,#8a7a00)",
    dococr: "linear-gradient(145deg,#20c997,#0b5c45)",
    whisper: "linear-gradient(145deg,#9775fa,#4a2f8c)",
    callaction: "linear-gradient(145deg,#38d9a9,#0b6b52)",
    store_web: "linear-gradient(145deg,#4dabf7,#1d4e7a)"
  };
  var TYPE_COLOR = {
    web: "linear-gradient(145deg,#2b3b6b,#1b2440)",
    android: "linear-gradient(145deg,#1e5c3a,#123425)",
    pc: "linear-gradient(145deg,#5a3b8c,#2f2050)",
    server: "linear-gradient(145deg,#5c4a1e,#342a10)"
  };

  /* 서버·캐시가 모두 안 될 때 보여 줄 최소 목록 (2026-12-14 라이브 확인분) */
  var FALLBACK = [
    { appId: "today", name: "가온누리 오늘현황", type: "web", url: "https://inuricompany-sudo.github.io/gaonnuri-today/", version: "62.4.1", releaseNote: "오늘 근무 현황판(웹앱). 홈 화면에 추가해 씁니다." },
    { appId: "widget", name: "가온누리 오늘현황 위젯", type: "android", package: "com.gaonnuri.todaywidget", url: "https://inuricompany-sudo.github.io/gaonnuri-today/", version: "2.19", releaseNote: "홈 화면 위젯에서 오늘 근무 현황을 바로 봅니다." },
    { appId: "esign", name: "가온누리 전자서명", type: "web", url: "https://inuricompany-sudo.github.io/gaonnuri-today/esign/", version: "v34", releaseNote: "계약서 전자서명(관리자 ?admin=1, 수신자 ?t=토큰)." },
    { appId: "bgsync", name: "가온누리 자동 올림", type: "android", package: "com.gaonnuri.bgsync", version: "1.5", releaseNote: "통화 후 요약·후속조치 자동 시행, 연락처 자동 저장." },
    { appId: "callhub", name: "가온누리 통화통합", type: "android", package: "com.gaonnuri.callhub", version: "1.8.3", releaseNote: "통화녹음·문자를 통화문자로그로 올리고 올린 폰을 구분합니다." },
    { appId: "payslip", name: "가온누리 급여명세서", type: "web", url: "https://inuricompany-sudo.github.io/gaonnuri-today/payslip/", version: "v1.4", releaseNote: "급여명세서 입력·미리보기·이미지 저장(이력은 구글시트)." }
  ];

  /* ---------- 상태 ---------- */
  var state = {
    apps: [],
    at: 0,               // 목록을 받아 온 시각
    source: "",          // live | cache | fallback
    authed: false,
    loading: false,
    err: "",
    filter: "all",
    tab: "chat",
    sheetApp: null,
    baselined: false
  };

  /* ---------- 작은 도구 ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function lsGet(k, d) {
    try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; }
  }
  function lsSet(k, v) {
    try { localStorage.setItem(k, v); } catch (e) { /* 사생활 보호 모드 등 */ }
  }
  function toastSafe(text, isErr) {
    try { if (typeof window.toast === "function") window.toast(text, isErr); } catch (e) { /* 무시 */ }
  }
  function pad2(n) { return String(n).padStart(2, "0"); }
  function hhmm(ts) {
    var d = new Date(Number(ts) || 0);
    if (isNaN(d.getTime())) return "";
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }
  function sizeText(n) {
    n = Number(n) || 0;
    if (!n) return "";
    if (n >= 1048576) return (n / 1048576).toFixed(1) + "MB";
    if (n >= 1024) return Math.round(n / 1024) + "KB";
    return n + "B";
  }

  /* ---------- 버전 비교 ---------- */
  function verParts(v) {
    return String(v == null ? "" : v).trim().replace(/^v/i, "")
      .split(/[^0-9]+/).filter(function (s) { return s !== ""; })
      .map(function (s) { return Number(s); });
  }
  /* a 가 b 보다 새로우면 1, 같으면 0, 예전이면 -1 */
  function verCmp(a, b) {
    var pa = verParts(a), pb = verParts(b);
    if (!pa.length && !pb.length) return 0;
    if (!pa.length) return -1;
    if (!pb.length) return 1;
    var n = Math.max(pa.length, pb.length);
    for (var i = 0; i < n; i++) {
      var x = pa[i] || 0, y = pb[i] || 0;
      if (x !== y) return x > y ? 1 : -1;
    }
    return 0;
  }

  /* ---------- 본 버전(localStorage) ---------- */
  function loadSeen() {
    try { return JSON.parse(lsGet(SEEN_KEY, "{}")) || {}; } catch (e) { return {}; }
  }
  function saveSeen(m) { lsSet(SEEN_KEY, JSON.stringify(m || {})); }
  function seenOf(appId) { return loadSeen()[appId] || null; }
  function isUpdated(a) {
    var s = seenOf(a.appId);
    if (!s || !s.v) return false;
    return verCmp(a.version, s.v) > 0;
  }
  function markSeen(a) {
    if (!a || !a.appId) return;
    var m = loadSeen();
    m[a.appId] = { v: String(a.version || ""), at: Date.now() };
    saveSeen(m);
    render();          /* 배너·타일·아래 안내를 새 상태로 다시 그린다 */
    updateDots();      /* 탭 빨간 점을 맞춘다 */
  }
  /* 처음 화면을 열었을 때는 지금 버전을 '본 것'으로 조용히 기준만 잡는다(배지 폭탄 방지) */
  function baselineIfFirst(apps) {
    var m = loadSeen();
    if (Object.keys(m).length) return false;
    var now = Date.now();
    apps.forEach(function (a) { m[a.appId] = { v: String(a.version || ""), at: now, base: 1 }; });
    saveSeen(m);
    state.baselined = true;
    return true;
  }

  /* ---------- 목록 캐시 ---------- */
  function saveCache(apps) {
    try { lsSet(CACHE_KEY, JSON.stringify({ at: Date.now(), apps: apps })); } catch (e) { /* 용량 초과 등 */ }
  }
  function readCache() {
    try {
      var o = JSON.parse(lsGet(CACHE_KEY, "null"));
      if (o && Array.isArray(o.apps) && o.apps.length) return o;
    } catch (e) { /* 무시 */ }
    return null;
  }

  /* ---------- 앱스토어 로그인 토큰(같은 주소에 있으면 함께 씀) ---------- */
  function readStoreToken() {
    try {
      return localStorage.getItem("sw2_token") || sessionStorage.getItem("sw2_token") || "";
    } catch (e) { return ""; }
  }

  /* ---------- 목록 받기 ---------- */
  function fetchCatalog(force) {
    var body = { action: "catalog" };
    var tk = readStoreToken();
    if (tk) body.token = tk;
    if (force) body.nocache = true;
    return fetch(STORE_API, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
      redirect: "follow"
    }).then(function (res) {
      return res.text();
    }).then(function (txt) {
      var d;
      try { d = JSON.parse(txt); } catch (e) { throw new Error("앱스토어 응답을 해석할 수 없습니다"); }
      if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || "앱 목록을 받지 못했습니다");
      return d;
    });
  }

  function loadCatalog(force) {
    if (state.loading) return Promise.resolve();
    state.loading = true;
    state.err = "";
    setMeta();
    spin(true);
    return fetchCatalog(force).then(function (d) {
      var apps = (d.apps || []).filter(function (a) { return a && a.appId; });
      if (!apps.length) throw new Error("앱 목록이 비어 있습니다");
      state.apps = apps;
      state.at = Date.now();
      state.source = "live";
      state.authed = !!d.authenticated;
      saveCache(apps);
      state.loading = false;
      spin(false);
      afterLoad();
    }).catch(function (err) {
      state.loading = false;
      spin(false);
      state.err = (err && err.message) || String(err);
      var c = readCache();
      if (c) {
        state.apps = c.apps; state.at = c.at; state.source = "cache";
      } else {
        state.apps = FALLBACK.slice(); state.at = 0; state.source = "fallback";
      }
      afterLoad();
    });
  }

  function afterLoad() {
    baselineIfFirst(state.apps);
    /* 분류 칩이 사라진 분류로 남아 있으면 '전체'로 되돌린다 */
    if (state.filter !== "all" && !state.apps.some(function (a) { return a.type === state.filter; })) {
      state.filter = "all";
    }
    render();
    updateDots();
    setMeta();
  }

  /* ---------- 그리기 ---------- */
  function iconInner(a) {
    var ic = a.icon != null && String(a.icon).trim() !== "" ? String(a.icon).trim() : (ICON[a.appId] || "");
    if (/^https?:\/\//i.test(ic)) return '<img src="' + esc(ic) + '" alt="" loading="lazy">';
    if (ic) return '<span class="icph">' + esc(ic) + "</span>";
    var ch = String(a.name || a.appId || "?").trim().charAt(0);
    return '<span class="icph">' + esc(ch || "?") + "</span>";
  }
  function colorOf(a) { return APP_COLOR[a.appId] || TYPE_COLOR[a.type] || TYPE_COLOR.web; }
  function updatedCount() {
    return state.apps.filter(isUpdated).length;
  }

  function render() {
    var chips = $("apsChips"), grid = $("apsGrid"), banner = $("apsBanner"), foot = $("apsFoot");
    if (!grid) return;

    /* 분류 칩 — 실제로 있는 분류만 */
    var types = TYPE_ORDER.filter(function (t) {
      return state.apps.some(function (a) { return a.type === t; });
    });
    var chipHtml = '<button type="button" class="chip' + (state.filter === "all" ? " on" : "") + '" data-type="all">전체 ' + state.apps.length + "</button>";
    types.forEach(function (t) {
      var n = state.apps.filter(function (a) { return a.type === t; }).length;
      chipHtml += '<button type="button" class="chip' + (state.filter === t ? " on" : "") + '" data-type="' + esc(t) + '">' + esc(TYPE_LABEL[t] || t) + " " + n + "</button>";
    });
    chips.innerHTML = chipHtml;

    /* 새 버전 배너 */
    var up = updatedCount();
    if (up > 0) {
      banner.hidden = false;
      banner.innerHTML = "<span>새 버전 <b>" + up + "개</b>가 있습니다. 아이콘의 빨간 점을 눌러 확인하세요.</span>" +
        '<button type="button" data-act="ackall">모두 확인</button>';
    } else {
      banner.hidden = true;
      banner.innerHTML = "";
    }

    /* 4열 그리드 */
    var list = state.apps.filter(function (a) { return state.filter === "all" || a.type === state.filter; });
    if (!list.length) {
      grid.innerHTML = '<div class="apsEmpty">표시할 앱이 없습니다.</div>';
    } else {
      grid.innerHTML = list.map(function (a) {
        var upd = isUpdated(a);
        var s = seenOf(a.appId);
        var ver = a.version ? String(a.version) : "";
        var title = a.name + (ver ? " · " + ver : "") + (TYPE_LABEL[a.type] ? " · " + TYPE_LABEL[a.type] : "");
        return '<button type="button" class="tile" data-app="' + esc(a.appId) + '" aria-label="' + esc(title) + '">' +
          '<span class="icw">' +
            '<span class="ic" style="background:' + colorOf(a) + '">' + iconInner(a) + "</span>" +
            '<span class="dot"' + (upd ? "" : " hidden") + "></span>" +
          "</span>" +
          '<span class="nm">' + esc(a.name) + "</span>" +
          '<span class="vr' + (upd ? " up" : "") + '">' +
            (upd && s && s.v ? esc(s.v) + " → " + esc(ver) : esc(ver || "-")) +
          "</span>" +
        "</button>";
      }).join("");
    }

    /* 아래 안내 */
    var says = [];
    if (state.source === "cache") {
      says.push('<span class="warn">앱스토어에 연결하지 못해 ' + esc(hhmm(state.at)) + "에 받아 둔 목록을 보여 줍니다.</span>");
      says.push("<br>" + esc(state.err));
    } else if (state.source === "fallback") {
      says.push('<span class="warn">앱스토어에 연결하지 못했습니다. 기본 목록만 보여 줍니다.</span>');
      if (state.err) says.push("<br>" + esc(state.err));
    } else if (!state.authed) {
      says.push("공개 앱만 보입니다. 앱스토어에서 로그인하면 관리자 앱까지 함께 보이고 바로 내려받을 수 있습니다.");
    }
    if (state.source !== "live") {
      says.push('<br><button type="button" class="fbtn" data-act="retry">다시 불러오기</button>');
    }
    says.push('<button type="button" class="fbtn" data-act="storeweb">가온누리 앱스토어 열기</button>');
    foot.innerHTML = says.join(" ");
  }

  function setMeta() {
    var el = $("apsMeta");
    if (!el) return;
    if (state.loading) { el.textContent = "불러오는 중…"; return; }
    if (!state.apps.length) { el.textContent = ""; return; }
    var up = updatedCount();
    var stamp = state.source === "live" ? hhmm(state.at) + " 기준"
      : state.source === "cache" ? hhmm(state.at) + " 캐시"
      : "기본 목록";
    el.textContent = state.apps.length + "개 · " + stamp + (up ? " · 새 버전 " + up : "");
  }

  function spin(on) {
    var b = $("apsRefresh");
    if (b) b.classList.toggle("spin", !!on);
  }

  /* ---------- 빨간 점 ---------- */
  function updateDots() {
    var dot = $("tabDot");
    if (dot) dot.hidden = updatedCount() === 0;
    /* 그리드의 아이콘 점·버전 글자도 다시 맞춘다 */
    var tiles = document.querySelectorAll("#apsGrid .tile");
    for (var i = 0; i < tiles.length; i++) {
      var id = tiles[i].getAttribute("data-app");
      var a = state.apps.filter(function (x) { return x.appId === id; })[0];
      if (!a) continue;
      var upd = isUpdated(a);
      var d = tiles[i].querySelector(".dot");
      if (d) d.hidden = !upd;
      var vr = tiles[i].querySelector(".vr");
      var s = seenOf(a.appId);
      if (vr) {
        vr.className = "vr" + (upd ? " up" : "");
        vr.textContent = (upd && s && s.v) ? (s.v + " → " + (a.version || "")) : (a.version || "-");
      }
    }
    setMeta();
  }

  /* ---------- 상세 바텀시트 ---------- */
  function primaryOf(a) {
    if (a.type === "web" && a.url) return { href: a.url, label: "앱 열기", kind: "open" };
    if (a.type === "server" && a.url) return { href: a.url, label: "주소 열기", kind: "open" };
    if (a.type === "pc" && a.url) return { href: a.url, label: "내려받기" + (sizeText(a.size) ? " (" + sizeText(a.size) + ")" : ""), kind: "download" };
    if (a.fileId) return { href: "https://drive.google.com/uc?export=download&id=" + encodeURIComponent(a.fileId), label: "내려받기" + (sizeText(a.size) ? " (" + sizeText(a.size) + ")" : ""), kind: "download" };
    if (a.url) return { href: a.url, label: "열기", kind: "open" };
    return { href: STORE_WEB, label: "앱스토어에서 받기", kind: "store" };
  }

  function openSheet(appId) {
    var a = state.apps.filter(function (x) { return x.appId === appId; })[0];
    if (!a) return;
    state.sheetApp = a;
    var s = seenOf(a.appId);
    var upd = isUpdated(a);
    var p = primaryOf(a);
    var h = "";

    h += '<div class="shHead">' +
      '<span class="shIc" style="background:' + colorOf(a) + '">' + iconInner(a) + "</span>" +
      '<div class="shTx"><b>' + esc(a.name) + "</b><small>" +
        esc(TYPE_LABEL[a.type] || a.type || "앱") +
        (a.version ? " · " + esc(a.version) : "") +
        (a.size ? " · " + esc(sizeText(a.size)) : "") +
      "</small></div>" +
      '<button type="button" class="shX" data-act="close" aria-label="닫기">✕</button>' +
    "</div>";

    if (upd) {
      h += '<div class="shUpd">새 버전 <b>' + esc(a.version) + "</b>" +
        (s && s.v ? ' <span>(지난번 ' + esc(s.v) + ")</span>" : "") + "</div>";
    }
    if (a.releaseNote) h += '<div class="shNote">' + esc(a.releaseNote) + "</div>";

    var meta = [];
    if (a.package) meta.push("패키지 " + esc(a.package));
    if (a.url) meta.push('<span style="word-break:break-all">' + esc(a.url) + "</span>");
    if (meta.length) h += '<div class="shMeta">' + meta.join("<br>") + "</div>";

    h += '<div class="shActs">';
    h += '<button type="button" class="shMain" data-act="primary" data-href="' + esc(p.href) + '">' + esc(p.label) + "</button>";
    if (p.kind !== "store" && (a.type === "android" || a.type === "pc") && a.fileId) {
      h += '<button type="button" class="shMain alt" data-act="drive">드라이브에서 바로 내려받기 (' + esc(sizeText(a.size) || "파일") + ")</button>";
    }
    h += '<div class="shLine">' +
      '<button type="button" class="shMain alt" data-act="copy">링크 복사</button>' +
      '<button type="button" class="shMain alt" data-act="storeweb">앱스토어에서 보기</button>' +
    "</div>";
    h += "</div>";
    h += '<button type="button" class="shTiny" data-act="close">닫기</button>';

    $("apsSheet").innerHTML = h;
    $("apsSheetBack").hidden = false;

    /* 여기까지 열어 봤으면 이 앱의 새 버전은 '확인한 것'으로 본다 */
    markSeen(a);
  }

  function closeSheet() {
    var back = $("apsSheetBack");
    if (back) back.hidden = true;
    var body = $("apsSheet");
    if (body) body.innerHTML = "";
    state.sheetApp = null;
  }

  function copyText(txt) {
    function fallback() {
      try {
        var ta = document.createElement("textarea");
        ta.value = txt;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        toastSafe("링크를 복사했습니다.");
      } catch (e) {
        toastSafe("복사하지 못했습니다. 길게 눌러 복사해 주세요.", true);
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toastSafe("링크를 복사했습니다."); }, fallback);
    } else {
      fallback();
    }
  }

  function openHref(href) {
    if (!href) { toastSafe("열 주소가 없습니다.", true); return; }
    /* noopener 옵션을 주면 window.open 이 null 을 돌려주므로 쓰지 않는다 */
    var w = window.open(href, "_blank");
    if (w) { try { w.opener = null; } catch (e) { /* 무시 */ } }
    else window.location.href = href;   /* 팝업이 막히면 같은 창에서 */
  }

  /* ---------- 탭 ---------- */
  function setTab(tab, silent) {
    var apps = tab === "apps";
    state.tab = apps ? "apps" : "chat";
    var panel = $("appsPanel");
    if (panel) panel.hidden = !apps;
    var tc = $("tabChat"), ta = $("tabApps");
    if (tc) { tc.classList.toggle("on", !apps); tc.setAttribute("aria-selected", String(!apps)); }
    if (ta) { ta.classList.toggle("on", apps); ta.setAttribute("aria-selected", String(apps)); }
    if (!silent) lsSet(TAB_KEY, state.tab);

    if (apps) {
      var t = $("t");
      if (t) t.blur();                                  /* 키보드 내리기 */
      /* 목록이 없거나 오래됐으면 받아 온다 */
      if (!state.apps.length) loadCatalog(false);
      else if (Date.now() - state.at > CACHE_MS) loadCatalog(false);
      var sc = $("apsScroll");
      if (sc) sc.scrollTop = 0;
    } else {
      closeSheet();
    }
  }

  /* 채팅 탭에도 새 대화 점을 붙인다(헤더의 전체 안읽음 배지를 그대로 따라간다) */
  function syncChatDot() {
    var src = $("totalUnreadBadge"), dst = $("chatDot");
    if (!src || !dst) return;
    dst.hidden = !!src.hidden;
  }

  /* ---------- 이벤트 ---------- */
  function wire() {
    var tc = $("tabChat"), ta = $("tabApps");
    if (tc) tc.addEventListener("click", function () { setTab("chat"); });
    if (ta) ta.addEventListener("click", function () { setTab("apps"); });

    var rf = $("apsRefresh");
    if (rf) rf.addEventListener("click", function () {
      if (state.loading) return;
      loadCatalog(true).then(function () {
        if (state.source === "live") toastSafe("앱 목록을 새로 받았습니다.");
      });
    });

    /* 칩 / 배너 / 타일 / 시트 / 하단 버튼 — 한 곳에서 위임 처리 */
    var panel = $("appsPanel");
    if (panel) panel.addEventListener("click", function (e) {
      var t = e.target;
      var chip = t.closest ? t.closest(".chip") : null;
      if (chip) {
        state.filter = chip.getAttribute("data-type") || "all";
        render();
        return;
      }
      var tile = t.closest ? t.closest(".tile") : null;
      if (tile) {
        openSheet(tile.getAttribute("data-app"));
        return;
      }
      var act = t.closest ? t.closest("[data-act]") : null;
      if (!act) return;
      var kind = act.getAttribute("data-act");
      if (kind === "close") { closeSheet(); }
      else if (kind === "retry") { loadCatalog(true); }
      else if (kind === "storeweb") { openHref(STORE_WEB); }
      else if (kind === "ackall") {
        var m = loadSeen();
        var now = Date.now();
        state.apps.forEach(function (a) { m[a.appId] = { v: String(a.version || ""), at: now }; });
        saveSeen(m);
        render();
        updateDots();
        toastSafe("새 버전 표시를 모두 확인 처리했습니다.");
      } else if (kind === "primary") {
        var href = act.getAttribute("data-href");
        if (state.sheetApp) markSeen(state.sheetApp);
        openHref(href);
      } else if (kind === "drive") {
        if (state.sheetApp && state.sheetApp.fileId) {
          openHref("https://drive.google.com/file/d/" + encodeURIComponent(state.sheetApp.fileId) + "/view");
        }
      } else if (kind === "copy") {
        var a2 = state.sheetApp;
        if (a2) {
          var p2 = primaryOf(a2);
          copyText(p2.href || STORE_WEB);
        }
      }
    });

    /* 시트 바깥을 누르면 닫기 */
    var back = $("apsSheetBack");
    if (back) back.addEventListener("click", function (e) { if (e.target === back) closeSheet(); });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state.tab === "apps" && !$("apsSheetBack").hidden) closeSheet();
    });

    /* 채팅 탭 새 대화 점 — 헤더 배지 변화를 따라간다 */
    var ub = $("totalUnreadBadge");
    if (ub && window.MutationObserver) {
      new MutationObserver(syncChatDot).observe(ub, {
        attributes: true, childList: true, characterData: true, subtree: true
      });
      syncChatDot();
    }

    /* 화면으로 돌아왔을 때: 앱 탭이면 목록이 오래됐는지 확인 */
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState !== "visible") return;
      if (state.tab === "apps" && state.apps.length && Date.now() - state.at > CACHE_MS) loadCatalog(false);
    });
  }

  /* ---------- 시작 ---------- */
  function init() {
    if (!$("appsPanel") || !$("tabApps")) return;   /* 이 화면에 탭이 없으면 아무 것도 하지 않는다 */

    /* 지난번 탭 기억 — 앱 탭에서 새로고침해도 그 자리로 */
    var last = lsGet(TAB_KEY, "chat");
    var c = readCache();
    if (c) { state.apps = c.apps; state.at = c.at; state.source = "cache"; }
    wire();
    if (state.apps.length) { render(); updateDots(); }

    if (last === "apps") setTab("apps", true);

    /* 첫 화면(채팅)이 뜬 뒤에 앱 목록을 한 번 받아 둔다 → 앱 탭 빨간 점을 미리 알 수 있다 */
    setTimeout(function () {
      if (state.loading) return;
      if (!state.at || Date.now() - state.at > CACHE_MS) loadCatalog(false);
      else if (state.source === "cache") loadCatalog(false);
    }, BOOT_DELAY_MS);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  /* 바깥에서 확인할 수 있게 최소한만 노출(디버깅·검수용) */
  window.AIStore = {
    reload: function () { return loadCatalog(true); },
    state: state,
    showTab: setTab
  };
})();
