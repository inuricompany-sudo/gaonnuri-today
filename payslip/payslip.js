/* 가온누리 급여명세서 — v3.9 (2026-12-31 · 최선임)
 *  v3.9: (1) 복사·카톡공유·PNG저장이 성공하면 서버 `logCopy` 로 이력 기록 — 시트 `명세서복사이력` 탭에 쌓입니다.
 *        (2) 관리자(admin) 로그인의 기본 화면 = 「복사 이력 리스트」(누가·언제·어떤 명세서를 복사했는지, 최신 200건).
 *            상단 탭 [복사 이력 | 명세서 작성]으로 언제든 기존 명세서 편집 화면을 씁니다.
 *        (3) general/hold 등 나머지 로그인은 빈 기본명세서로 엽니다 — 남아 있던 localStorage 초안을 복원하지 않고 비웁니다.
 *            예외: 오늘앱 [종료] 탭에서 산모를 눌러 `from=today` 링크로 들어온 경우만 기본사항을 채웁니다.
 *        (4) 세션 토큰 4칸(role.actor.exp.sig)의 로그인 구분(actor)을 읽습니다(예전 3칸 토큰은 actor=role).
 *  v3.8: 오늘현황 viewer_hold(보기+지급보류)도 general 권한으로 자동 진입 — 부모 role viewer_hold 를 general 로 매핑합니다.
 *        단, 급여명세 백엔드 meta 버전이 2.5.0 이상일 때만 그 비밀번호를 서버 login 으로 보냅니다(그 전 백엔드는 오입력을 전역으로 세어
 *        5회면 10분 잠금이라 위험 — 미만이면 기존처럼 자체 로그인 화면). 백엔드 v2.5.0 이 viewer_hold 비밀번호를 general 로 판정합니다.
 *  v3.7: 오늘현황 하단탭 내장(?embed=1) — 오늘현황 로그인 비밀번호를 같은 출처 부모에서 받아 서버 login 으로 세션 생성(무재로그인, 코드에 비밀번호 없음).
 *        부모 앱 권한(admin/viewer)과 다른 세션은 버림. boot 에 남아 있던 미정의 kakaoInit() 참조 제거.
 *  v3.6.3: `(소급)` 은 카드를 늦게 찍었을 뿐 실제 근무라 **급여 일수에 포함**합니다(예찬 님 확정 2026-12-22: "소급은 카드를 늦게 찍었을 뿐 급여는 정상적으로 나가는거야").
 *          급여에서 빼는 표기는 `(카드)`·`(실근무X)` 등만 — 참고 줄 문구도 '카드 등'으로 고쳤습니다.
 *  v3.6.2: [카톡으로 보내기]에서 링크·피드 카드(Kakao.Share)와 안내문을 빼고, 명세표 PNG 이미지만 내보내도록 변경.
 *          (Web Share API `files`에 순수 PNG 파일만 전달, 캐시 준비 시 클릭 즉시 동기 호출, 미지원 기기는 이미지 미리보기 시트)
 *  v3.6.1: 인라인 편집 중 Enter 없이 다른 칸이나 산모별 내역·소득세·기간·귀속월·저장 버튼을 누르면
 *          commitEdit() 대신 endEdit(true)가 호출되어 방금 고친 값이 초기화되던 버그 수정.
 *  v3.6: `[N월근무표]`를 실근무(급여) 기준으로 보고, 산모 이름 뒤 `(카드)`·`(소급)`·`(실근무X)` 가 붙은 칸은
 *        급여 일수에서 뺍니다(2026-12-11 예찬님 확정 — 슬랙 스레드 1796976014.654469).
 *        뺀 날은 산모별 근무 내역 시트 아래에 `카드·소급으로 적힌 2일은 급여에서 뺐습니다 — 선지혜(소급) 2일` 로 참고만 보여 줍니다.
 *  v3.5.4: 비밀번호 확인을 서버에만 맡기고 화면 코드에서 비밀번호 해시를 없앴습니다(공개 저장소 노출 제거).
 *  v3.5.3: [PNG 저장]은 휴대폰에서도 미리보기(카톡으로 보내기) 시트를 거치지 않고 **바로 파일로 저장**합니다. (2026-12-11 예찬님 지시)
 *          · 미리보기 시트의 주 버튼도 [PNG로 저장](직접 다운로드)으로 바꿔 오해가 없게 했습니다.
 *  v3.5: [카톡으로 보내기]를 전자서명 앱(esign)과 같은 카카오 공유(Kakao.Share)로 통일 —
 *        명세서 PNG를 카카오에 올려(uploadImage) '이미지 카드'로 보내고, 카카오톡 친구/채팅방 선택창이 뜹니다.
 *  모바일 인라인 편집: 화면에 급여명세표 한 장만 두고, 표의 값을 눌러 그 자리에서 고칩니다.
 *  - 근무표(`{M}월근무표`)·관리현황을 서버가 읽어 산모별 근무를 채워 줍니다.
 *  - **만근수당은 그 달 전체 근무일수 합**(산모가 달라도 20일↑), **기본급·차비는 산모 기준**(전달 이월 포함)으로 계산합니다.
 *  - 기본급·차비지원·소득세·만근수당은 표/규칙대로 자동 계산되고, 직접 고칠 수도 있습니다.
 *  - 이미지(PNG)로 저장할 때는 편집 힌트를 지운 깨끗한 정식 명세표만 담습니다.
 *  - 모바일에서도 [PNG 저장]은 `a.download` 로 바로 저장하고, 미리보기에서는 길게 눌러 저장합니다. [카톡으로 보내기]는 카카오 공유(Kakao.Share)·Web Share를 씁니다.
 *    (Android WebView·인앱 브라우저에서 "열 수 있는 앱이 없습니다"가 뜨던 문제)
 *  - 오늘앱 연동 규격 그대로: `?from=today&name=…&mom=…&days=…` · `localStorage['gn_ps_draft']`
 */
(function () {
  'use strict';

  /* 배포한 Apps Script 웹앱 주소 (exec) — v2.0.0 (2026-12-09 최선임) */
  var API = 'https://script.google.com/macros/s/AKfycbyVHLMXeJ-z-c5fhfcZAVY3Wlk1SJlMGp13JeLKFtLr1G-UyI-zV02k8zx-xiRcPVWmRQ/exec';
  var VER = 'v3.9';

  /* v3.5.4(보안): 비밀번호 확인은 서버가 합니다. 화면 코드에는 해시도 두지 않습니다. */
  var K_SESS = 'gn_ps_sess', K_EXP = 'gn_ps_exp', K_DRAFT = 'gn_ps_draft2';
  /* 오늘앱(홍대리)이 같은 오리진에 써 두는 초안 키 — 규격을 그대로 받아 씁니다 */
  var K_TODAY = 'gn_ps_draft';
  /* v3.7 (2026-12-31, 이예찬 님 지시 #88383): 오늘현황 하단탭 내장(?embed=1) — 부모가 준 비밀번호로 서버 로그인 */
  var EMBED = /[?&]embed=1(&|$)/.test(location.search);
  var EMBED_TRIED = false;

  var SESS = '', OFFLINE = false, CUR_ID = '';
  /* v3.9: 로그인 구분 — ROLE: 'admin' | 'general', ACTOR: 'admin' | 'general' | 'hold' */
  var ROLE = '', ACTOR = '';
  var VIEW = 'edit';            /* admin: 'logs'(기본) | 'edit' */
  var ENTERED = false;          /* 첫 진입 초기 채움 1회 */
  var LOGS = [], LOG_FILTER = 'all';

  /* 시트에서 읽어 온 규칙 (서버 `rules`) */
  var RULES = { daily: 110000, fullDays: 20, fullAmount: 50000, transDefault: 5000, taxRate: 0.033 };

  /* 화면 한 장의 상태 — 이 객체가 명세표의 전부입니다. */
  var S = {
    dept: '가온누리', position: '산모신생아건강관리사', name: '', month: '',
    from: '', to: '', hours: '',
    base: 0, full: 0, trans: 0, annual: 0, extra: 0,
    pension: 0, health: 0, care: 0, employ: 0, tax: 0,
    note: '',
    daily: 110000,
    rows: [],                       /* [{mother, days, daysMonth, daysPrev, prev, rate, cls, region, start, end, cardDays}] */
    excluded: null,                 /* 근무표에서 급여 일수에서 뺀 칸(카드·실근무X 등 — 소급은 포함) — 참고 표시용 */
    monthlyDays: null,              /* 서버가 알려 준 그 달 총 근무일수(산모 전부 합) — 만근 판정용. null이면 표 일수로 */
    autoFull: true,
    taxMode: 'total',               /* total | notextra | manual */
    manual: { base: false, full: false, trans: false },
    noteTouched: false
  };

  var FIELDS = {
    dept: 'text', position: 'text', name: 'text', month: 'month', period: 'period', hours: 'text',
    base: 'money', full: 'money', trans: 'money', annual: 'money', extra: 'money',
    pension: 'money', health: 'money', care: 'money', employ: 'money', tax: 'tax',
    note: 'note'
  };

  function $(id) { return document.getElementById(id); }
  function slipEl() { return $('slip'); }
  function cellEl(f) { return slipEl().querySelector('[data-f="' + f + '"]'); }

  /* ---------- 작은 도구 ---------- */
  function money(n, blankZero) {
    n = Math.round(Number(n) || 0);
    if (!n && blankZero) return '';
    return n.toLocaleString('ko-KR');
  }
  function inMoney(n) { n = Math.round(Number(n) || 0); return n ? n.toLocaleString('ko-KR') : ''; }
  function digits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
  function num(v) { return Number(digits(v)) || 0; }
  function pad2(s) { s = String(s); while (s.length < 2) s = '0' + s; return s; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function thisMonth() { return today().slice(0, 7); }
  function shortDate(d) {          /* 2026-11-19 → 11.19 */
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return '';
    return d.slice(5, 7).replace(/^0/, '') + '.' + d.slice(8, 10);
  }
  function fullDate(d) {           /* 2026-11-19 → 2026.11.19 */
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return '';
    return d.slice(0, 4) + '.' + d.slice(5, 7) + '.' + d.slice(8, 10);
  }
  function monthText(m) {          /* 2026-12 → 2026년 12월 */
    if (!/^\d{4}-\d{2}$/.test(String(m || ''))) return m || '';
    return m.slice(0, 4) + '년 ' + Number(m.slice(5, 7)) + '월';
  }
  function periodText() {
    if (!S.from && !S.to) return '';
    if (!S.from) return '~ ' + fullDate(S.to);
    if (!S.to) return fullDate(S.from) + ' ~';
    if (S.from.slice(0, 4) === S.to.slice(0, 4)) return fullDate(S.from) + ' ~ ' + shortDate(S.to);
    return fullDate(S.from) + ' ~ ' + fullDate(S.to);
  }
  function moneyText(n) { return money(n, true); }
  function won(n) { return money(n) + '원'; }

  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3000);
  }

  function sha256(s) {
    var enc = new TextEncoder().encode(s);
    return crypto.subtle.digest('SHA-256', enc).then(function (buf) {
      var b = new Uint8Array(buf), o = '';
      for (var i = 0; i < b.length; i++) o += ('0' + b[i].toString(16)).slice(-2);
      return o;
    });
  }

  /* ---------- 서버 ---------- */
  function api(action, data) {
    var body = JSON.stringify(Object.assign({ action: action, session: SESS }, data || {}));
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: body,
      redirect: 'follow'
    }).then(function (r) { return r.json(); });
  }

  /* ---------- 잠금 ---------- */
  function store(kind, key, val) {
    try {
      var st = kind === 'local' ? localStorage : sessionStorage;
      if (val === null) st.removeItem(key); else st.setItem(key, val);
    } catch (e) {}
  }
  function read(key) {
    try { return localStorage.getItem(key) || sessionStorage.getItem(key) || ''; } catch (e) { return ''; }
  }
  function setSession(tok, remember, exp) {
    SESS = tok || '';
    var sf = sessOf_(tok); ROLE = sf.role; ACTOR = sf.actor;
    if (!tok) {
      store('local', K_SESS, null); store('local', K_EXP, null);
      store('session', K_SESS, null); store('session', K_EXP, null);
      return;
    }
    var kind = remember ? 'local' : 'session';
    store(kind, K_SESS, tok);
    store(kind, K_EXP, String(exp || (Date.now() + 30 * 24 * 3600 * 1000)));
  }
  function gateMsg(m) { $('gateMsg').textContent = m || ''; }

  /* ---------- v3.7: 오늘현황 내장(embed=1) · 무재로그인 ----------
     · 같은 출처의 부모(오늘현황)만 postMessage 를 주고받습니다. 코드에 비밀번호는 없습니다.
     · 부모가 넘겨준 비밀번호를 이 앱 서버(login)가 검증해 세션을 만듭니다. 부모 권한과 다른 세션은 버립니다. */
  function sessRole_(tok) { var p = String(tok || '').split('.'); return (p[0] === 'admin' || p[0] === 'general') ? p[0] : ''; }
  /* v3.9: 토큰에서 권한과 로그인 구분(actor)을 읽습니다 — 4칸(role.actor.exp.sig), 예전 3칸(role.exp.sig → actor=role) */
  function sessOf_(tok) {
    var p = String(tok || '').split('.'), role = '', actor = '';
    if (p.length === 4) { role = p[0]; actor = p[1]; }
    else if (p.length === 3) { role = p[0]; actor = p[0]; }
    if (role !== 'admin' && role !== 'general') return { role: '', actor: '' };
    if (actor !== 'admin' && actor !== 'general' && actor !== 'hold') actor = role;
    if (role === 'admin') actor = 'admin';
    if (role === 'general' && actor === 'admin') actor = 'general';
    return { role: role, actor: actor };
  }
  /* v3.8: 서버 meta.version 이 기준 버전 이상인지 (예: 2.5.0) */
  function embVerAtLeast_(v, a, b, c) {
    var m = String(v || '').match(/(\d+)\.(\d+)\.(\d+)/);
    if (!m) return false;
    var x = [Number(m[1]), Number(m[2]), Number(m[3])], y = [a, b, c];
    for (var i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] > y[i]; }
    return true;
  }
  function embedAsk_() {
    if (!EMBED) return;
    try { document.documentElement.classList.add('embed'); } catch (e) {}
    var btn = $('btnLogin'); if (btn) btn.disabled = true;
    gateMsg('오늘현황 로그인으로 연결하고 있습니다…');
    try { if (window.parent !== window) window.parent.postMessage({ type: 'gn-embed-auth-request', app: 'payslip' }, location.origin); } catch (e) {}
    var timer = setTimeout(function () { if (!SESS) { if (btn) btn.disabled = false; gateMsg(''); } }, 6000);
    window.addEventListener('message', function (ev) {
      if (ev.origin !== location.origin) return;                       // 같은 출처만
      if (window.parent === window || ev.source !== window.parent) return;   // 부모 창만
      var d = ev.data;
      if (!d || typeof d !== 'object' || d.type !== 'gn-embed-auth') return;
      clearTimeout(timer);
      var pin = String(d.pin || '');
      var isHold = (d.role === 'viewer_hold');                          // v3.8: viewer_hold(보기+지급보류) → general
      var want = d.role === 'admin' ? 'admin' : ((d.role === 'viewer' || isHold) ? 'general' : '');
      if (SESS && want && sessRole_(SESS) && sessRole_(SESS) !== want) lock();   // 권한이 바뀌었으면 세션 버리고 잠금 화면으로
      if (SESS || !pin || EMBED_TRIED) { if (!SESS) { if (btn) btn.disabled = false; gateMsg(''); } return; }
      var go = function () {
        if (EMBED_TRIED) { if (!SESS) { if (btn) btn.disabled = false; gateMsg(''); } return; }
        EMBED_TRIED = true;
        gateMsg('확인 중…');
        api('login', { password: pin }).then(function (r) {
          if (!r || !r.ok || (want && r.role && r.role !== want)) { if (btn) btn.disabled = false; gateMsg(''); return; }
          setSession(r.session, false, r.exp);
          if (r.actor) ACTOR = r.actor;
          enter(false);
        }).catch(function () { if (btn) btn.disabled = false; gateMsg(''); });
      };
      /* v3.8: viewer_hold 비밀번호는 백엔드가 general 로 받아줄 때(meta 버전 2.5.0 이상)만 보냅니다.
         그 전 백엔드는 이 비밀번호를 오입력으로 세어(5회면 전체 10분 잠금) 위험하므로, 기존처럼 자체 로그인 화면만 띄웁니다. */
      if (isHold) {
        api('meta').then(function (mm) {
          if (embVerAtLeast_(mm && mm.version, 2, 5, 0)) go();
          else { if (btn) btn.disabled = false; gateMsg(''); }
        }).catch(function () { if (btn) btn.disabled = false; gateMsg(''); });
        return;
      }
      go();
    });
  }

  function doLogin() {
    var pw = $('pw').value;
    if (!pw) { gateMsg('비밀번호를 입력하세요.'); return; }
    gateMsg('확인 중…');
    $('btnLogin').disabled = true;
    api('login', { password: pw }).then(function (r) {
      $('btnLogin').disabled = false;
      if (!r || !r.ok) {
        if (r && r.error === 'locked') { gateMsg('5회 틀렸습니다. 10분 뒤에 다시 열어 주세요.'); return; }
        if (r && r.error === 'bad_password') { gateMsg('비밀번호가 맞지 않습니다. (' + (r.left || '') + '회 남음)'); return; }
        gateMsg('로그인하지 못했습니다. 잠시 뒤 다시 해 주세요.'); return;
      }
      setSession(r.session, $('remember').checked, r.exp);
      if (r.actor) ACTOR = r.actor;
      enter(false);
    }).catch(function () {
      /* 서버에 못 닿았을 때: 이미 로그인한 적이 있는 기기만 오프라인으로 연다
         (불러오기·이력만 안 되고 명세서 만들기·이미지 저장은 된다) */
      $('btnLogin').disabled = false;
      if (read(K_SESS)) { enter(true); return; }
      gateMsg('서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
    });
  }

  /* v3.9: 로그인 역할에 따른 첫 화면 채움
     · admin        : 남아 있던 초안(오늘앱 초안 → 이 앱 초안)을 그대로 복원하고 「복사 이력」 화면으로 엽니다.
     · general/hold : 빈 기본명세서. 초안(localStorage)은 복원하지 않고 비웁니다.
       단, 오늘앱에서 산모를 눌러 `from=today` 링크로 들어온 경우만 기본사항을 채웁니다(예외). */
  function initialFill_() {
    var todayLink = !!(params && params.from === 'today' && hasLinkParams(params));
    if (ROLE === 'admin') {
      VIEW = todayLink ? 'edit' : 'logs';
      if (!restoreDraft()) {
        if (pendingParams && pendingParams.name) S.name = pendingParams.name;
        if (pendingParams && pendingParams.month) S.month = pendingParams.month;
      }
      recalc({ silent: true });
      return;
    }
    VIEW = 'edit';
    try { localStorage.removeItem(K_DRAFT); } catch (e) {}
    if (todayLink) {
      if (!restoreDraft()) {
        if (pendingParams && pendingParams.name) S.name = pendingParams.name;
        if (pendingParams && pendingParams.month) S.month = pendingParams.month;
      }
    } else {
      try { localStorage.removeItem(K_TODAY); } catch (e2) {}
      blank(true);
    }
    recalc({ silent: true });
  }

  /* v3.9: 역할별 화면 — admin 만 상단 탭(복사 이력 | 명세서 작성)과 복사 이력 화면을 봅니다. */
  function applyRoleView_() {
    var adm = (ROLE === 'admin');
    try { document.documentElement.classList.toggle('adm', adm); } catch (e0) {}
    var tabs = $('admTabs'); if (tabs) tabs.classList.toggle('hidden', !adm);
    var logsOn = adm && VIEW === 'logs';
    var cl = $('copyLogs'); if (cl) cl.classList.toggle('hidden', !logsOn);
    ['topBar', 'slipStage', 'fab', 'saveState'].forEach(function (id) {
      var el = $(id); if (el) el.classList.toggle('hidden', logsOn);
    });
    var tl = $('admTabLogs'), te = $('admTabEdit');
    if (tl) tl.classList.toggle('on', VIEW === 'logs');
    if (te) te.classList.toggle('on', VIEW === 'edit');
    if (logsOn) loadCopyLogs();
  }

  function setView(v) {
    VIEW = (ROLE === 'admin') ? (v === 'logs' ? 'logs' : 'edit') : 'edit';
    applyRoleView_();
    if (VIEW === 'edit') paint();
  }

  function enter(offline) {
    OFFLINE = !!offline;
    $('gate').classList.add('hidden');
    $('app').classList.remove('hidden');
    $('offlineBar').classList.toggle('hidden', !OFFLINE);
    if (!ENTERED) { ENTERED = true; initialFill_(); }
    if (!OFFLINE) { loadAdmins(); loadRules(); loadMothers(); }
    applyRoleView_();
    paint();
    afterLogin();
    /* 오늘앱 초안·이력으로 채운 화면도 만근은 그 달 전체 근무일수로 판정합니다 */
    if (!OFFLINE && S.name && S.monthlyDays === null && S.rows.length && !prefillBusy) syncMonthly();
  }

  function lock() {
    setSession('', false);
    SESS = '';
    ROLE = ''; ACTOR = ''; ENTERED = false; EMBED_TRIED = false;
    VIEW = 'edit'; LOGS = []; LOG_FILTER = 'all';
    try { document.documentElement.classList.remove('adm'); } catch (e1) {}
    CUR_ID = '';
    $('app').classList.add('hidden');
    $('gate').classList.remove('hidden');
    var lb = $('btnLogin'); if (lb) lb.disabled = false;   // v3.7: 내장 자동연결 뒤 잠금에서도 직접 입력으로 열 수 있게
    $('pw').value = '';
    gateMsg('');
    closeSheet();
    $('history').classList.add('hidden');
    var cl = $('copyLogs'); if (cl) cl.classList.add('hidden');
    var at = $('admTabs'); if (at) at.classList.add('hidden');
  }

  /* ---------- 계산 ---------- */
  function rowDays() {
    var d = 0;
    S.rows.forEach(function (r) { d += Number(r.days) || 0; });
    return d;
  }
  function rowTrans() {
    var t = 0;
    S.rows.forEach(function (r) { t += (Number(r.days) || 0) * (Number(r.rate) || 0); });
    return t;
  }
  function totals() {
    var pay = S.base + S.full + S.trans + S.annual + S.extra;
    var ded = S.pension + S.health + S.care + S.employ + S.tax;
    return { pay: pay, ded: ded, net: pay - ded };
  }

  /* 만근 판정에 쓰는 "그 달 총 근무일수"
   *  - 서버(`monthly`·`prefill`)가 그 달 근무표의 산모별 일수를 모두 더해 알려 줍니다.
   *  - 서버 값이 없으면(수동 작성·서버 미응답) 표에 적힌 일수 합으로 판정합니다. */
  function monthTotal() {
    if (S.monthlyDays === null || S.monthlyDays === undefined || isNaN(Number(S.monthlyDays))) return rowDays();
    return Math.max(0, Number(S.monthlyDays) || 0);
  }
  function monthNo() { return Number(String(S.month || '').slice(5, 7)) || 0; }

  function recalc(opts) {
    opts = opts || {};
    var days = rowDays();
    var daily = Number(S.daily) || RULES.daily || 110000;
    var fd = RULES.fullDays || 20;
    if (!S.manual.base) S.base = days * daily;
    /* 만근수당은 산모가 달라져도 그 달 총 근무일수로 판단합니다(이월 일수는 빼고). */
    if (!S.manual.full) S.full = (S.autoFull && monthTotal() >= fd) ? (RULES.fullAmount || 50000) : 0;
    if (!S.manual.trans) S.trans = rowTrans();
    var pay = S.base + S.full + S.trans + S.annual + S.extra;
    if (S.taxMode !== 'manual') {
      var baseTax = S.taxMode === 'notextra' ? pay - S.extra : pay;
      S.tax = Math.round(baseTax * (RULES.taxRate || 0.033));
    }
    if (!S.noteTouched) S.note = buildNote();
    paint();
    if (!opts.silent) saveDraft();
  }

  function buildNote() {
    if (!S.rows.length) return '';
    var daily = Number(S.daily) || 110000;
    return S.rows.filter(function (r) { return (Number(r.days) || 0) > 0 || r.mother; }).map(function (r) {
      var d = Number(r.days) || 0, rt = Number(r.rate) || 0;
      var one = (r.mother || '○○') + '산모님';
      if (d) one += ' ' + d + '일근무 ' + daily + '*' + d;
      if (rt && d) one += ' + 차비지원 ' + rt + '*' + d;
      return one;
    }).join(' / ');
  }

  /* ---------- 그리기 ---------- */
  function setVal(f, txt) {
    var c = cellEl(f);
    if (!c || c.classList.contains('editing')) return;
    var v = c.querySelector('.val');
    if (v) v.textContent = txt == null ? '' : String(txt);
    if (FIELDS[f]) {
      if (txt == null || txt === '') c.setAttribute('data-empty', '');
      else c.removeAttribute('data-empty');
    }
  }

  function rowsSummary() {
    if (!S.rows.length) return '';
    var prevSum = 0;
    S.rows.forEach(function (r) { prevSum += Number(r.daysPrev) || 0; });
    if (S.rows.length === 1) {
      var r = S.rows[0], d = Number(r.days) || 0;
      /* 오늘앱에서 일수 없이(0일) 넘어온 줄은 '0일'이 아니라 확인할 거리로 보여 줍니다 */
      var one = (r.mother || '산모') + (d ? ' ' + d + '일' : ' 일수 미정');
      if (d && Number(r.daysPrev)) one += ' · 이월 ' + r.daysPrev + '일 포함';
      return one;
    }
    return S.rows.length + '명 · ' + rowDays() + '일' + (prevSum ? ' (이월 ' + prevSum + '일)' : '');
  }

  /* 만근수당 칸 아래 작은 글씨 — 왜 켜졌는지/꺼졌는지 한눈에 (화면에만, 이미지에는 안 들어감) */
  function fullHint() {
    var fd = RULES.fullDays || 20, mt = monthTotal();
    var label = (monthNo() ? monthNo() + '월 ' : '') + '총 ' + mt + '일';
    if (S.manual.full) return '직접 입력 · ' + label;
    if (!S.autoFull) return label + ' · 자동 끔';
    if (mt >= fd) return label + ' · ' + fd + '일↑ 자동';
    return label + ' · ' + fd + '일 미달';
  }

  function paint() {
    setVal('dept', S.dept);
    setVal('position', S.position);
    setVal('name', S.name);
    setVal('month', monthText(S.month));
    setVal('period', periodText());
    setVal('hours', S.hours);

    ['base', 'full', 'trans', 'annual', 'extra', 'pension', 'health', 'care', 'employ', 'tax'].forEach(function (f) {
      setVal(f, moneyText(S[f]));
    });

    var t = totals();
    setVal('pay', moneyText(t.pay));
    setVal('ded', moneyText(t.ded));
    setVal('total', moneyText(t.pay));
    setVal('dedtotal', moneyText(t.ded));
    setVal('net', moneyText(t.net));
    setVal('note', S.note);

    /* 칸 아래 작은 안내 — 화면에서만 보이고 이미지에는 들어가지 않습니다 */
    var bSub = cellEl('base') && cellEl('base').querySelector('.sub');
    if (bSub) bSub.textContent = rowsSummary();
    var tSub = cellEl('trans') && cellEl('trans').querySelector('.sub');
    if (tSub) tSub.textContent = rowDays() ? (money(S.rows[0] && S.rows[0].rate) || '0') + '×' + rowDays() + '일' : '';
    var fSub = cellEl('full') && cellEl('full').querySelector('.sub');
    if (fSub) fSub.textContent = fullHint();
    var xSub = cellEl('tax') && cellEl('tax').querySelector('.sub');
    if (xSub) xSub.textContent = S.taxMode === 'manual' ? '직접 입력' : (S.taxMode === 'notextra' ? '3.3% 부가제외' : '3.3% 자동');

    /* 작은 회색 글씨가 있는 칸은 '+' 대신 그 글씨로 눌러 볼 수 있게 합니다 */
    ['base', 'full', 'trans', 'tax'].forEach(function (f) {
      var c = cellEl(f);
      if (!c) return;
      var s = c.querySelector('.sub');
      if (s && String(s.textContent || '').trim()) c.removeAttribute('data-empty');
    });

    /* 상단 미니 바 동기화 */
    if ($('f-name').value !== S.name) $('f-name').value = S.name;
    if (S.month && $('f-month').value !== S.month) $('f-month').value = S.month;

    /* 표 아래 요약 */
    var days = rowDays();
    var daily = Number(S.daily) || 110000;
    var bits = [];
    if (days) bits.push(days + '일 × ' + money(daily) + '원 = ' + won(days * daily));
    if (S.autoFull && !S.manual.full) {
      var fd0 = RULES.fullDays || 20, mt0 = monthTotal();
      bits.push((monthNo() ? monthNo() + '월 ' : '') + '총 ' + mt0 + '일' +
        (mt0 >= fd0 ? ' — 만근 포함' : ' — 만근(' + fd0 + '일) 미달'));
    }
    if (S.manual.full) bits.push('만근수당 직접 입력');
    if (!days && S.rows.length) bits.push('산모별 근무일수를 적으면 기본급이 계산됩니다');
    if (S.manual.base || S.manual.trans || S.manual.full) bits.push('금액 직접 수정됨');
    $('belowsum').textContent = bits.join(' · ');

    /* 열려 있는 시트의 합계 줄 */
    if (sheetKind === 'rows') paintSheetSum();

    /* 보낼 때 바로 쓸 수 있게 이미지를 미리 만들어 둡니다(입력이 멈춘 뒤 1.2초) */
    prewarm();
  }

  /* ---------- 인라인 편집 ---------- */
  var editingCell = null, editingKeep = '';

  function endEdit(restore) {
    if (!editingCell) return;
    var td = editingCell, keep = editingKeep;
    editingCell = null; editingKeep = '';
    td.classList.remove('editing');
    if (restore && keep) td.innerHTML = keep;
  }

  function beginEdit(td) {
    var f = td.getAttribute('data-f');
    var kind = FIELDS[f];
    if (!kind) return;
    if (editingCell && editingCell !== td) commitEdit();
    if (kind === 'tax') { openTax(); return; }
    if (kind === 'period') { openPeriod(); return; }
    if (kind === 'month') { openMonth(); return; }

    editingCell = td;
    editingKeep = td.innerHTML;
    td.classList.add('editing');
    td.removeAttribute('data-empty');

    var inp = document.createElement('input');
    inp.className = 'cellIn' + (kind === 'note' ? ' note' : '') + (f === 'name' ? ' nm' : '') + (kind === 'text' ? ' txt' : '');
    if (kind === 'money') {
      inp.inputMode = 'numeric';
      inp.value = S[f] ? Number(S[f]).toLocaleString('ko-KR') : '';
    } else if (kind === 'month') {
      inp.type = 'month';
      inp.value = S[f] || '';
    } else {
      inp.type = 'text';
      inp.value = S[f] || '';
    }
    td.innerHTML = '';
    td.appendChild(inp);
    try { inp.focus({ preventScroll: true }); } catch (e) { inp.focus(); }
    if (kind !== 'month') inp.select();

    if (kind === 'money') {
      inp.addEventListener('input', function () {
        var d = digits(inp.value);
        inp.value = d ? Number(d).toLocaleString('ko-KR') : '';
      });
    }
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
      if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
    });
    inp.addEventListener('blur', function () {
      /* 다른 칸으로 옮겨 갈 때는 그쪽 beginEdit이 먼저 정리합니다 */
      setTimeout(function () { if (editingCell === td && document.activeElement !== inp) commitEdit(); }, 60);
    });
    if (kind === 'month') inp.addEventListener('change', function () { commitEdit(); });
  }

  function commitEdit() {
    if (!editingCell) return;
    var td = editingCell, f = td.getAttribute('data-f'), kind = FIELDS[f];
    var inp = td.querySelector('input');
    var raw = inp ? inp.value : '';
    if (kind === 'money') {
      S[f] = num(raw);
      if (f === 'base' || f === 'trans' || f === 'full') S.manual[f] = true;
    } else if (kind === 'month') {
      S.month = raw || '';
      S.monthlyDays = null;      /* 달이 바뀌면 그 달 근무일수를 다시 불러와야 합니다 */
    } else if (f === 'note') {
      S.note = String(raw);
      S.noteTouched = true;
    } else {
      S[f] = String(raw);
    }
    endEdit(true);
    recalc();
    if (kind === 'month') toast('귀속월을 ' + S.month + '(으)로 바꿨습니다.');
  }

  function cancelEdit() {
    if (!editingCell) return;
    endEdit(true);
    paint();
  }

  /* ---------- 산모별 내역 시트 ---------- */
  var sheetKind = '';
  function openSheet(kind, title, html) {
    sheetKind = kind;
    $('sheetTitle').textContent = title;
    $('sheetBody').innerHTML = html;
    $('sheetWrap').classList.remove('hidden');
  }
  function closeSheet() {
    if ($('sheetWrap').classList.contains('hidden')) return;
    $('sheetWrap').classList.add('hidden');
    sheetKind = '';
    $('sheetBody').innerHTML = '';
    saveDraft();
  }

  function openRows() {
    if (editingCell) commitEdit();
    var html = '';
    html += '<div class="shLine">일당 <input id="shDaily" class="num" inputmode="numeric" value="' + inMoney(S.daily) + '" aria-label="일당"> 원</div>';
    html += '<label class="shChk"><input type="checkbox" id="shAutoFull"' + (S.autoFull ? ' checked' : '') +
      '><span>만근수당 자동 (그 달 총 ' + (RULES.fullDays || 20) + '일 이상)<small>' + monthTotalLine() + '</small></span></label>';
    html += '<div class="shHead"><span>산모</span><span>일수</span><span>차비단가</span><span></span></div>';
    html += '<div id="shRows"></div>';
    html += '<button class="shAdd" id="shAdd">+ 산모 추가</button>';
    html += '<div class="shSum" id="shSum"></div>';
    html += '<p class="histReset">입력하는 대로 명세표가 다시 계산됩니다. 금액을 직접 고쳐 두었다면 <a href="#" id="shReset">표대로 다시 계산</a>.</p>';
    html += '<div class="shBtns"><button class="go" data-sheet-close>명세표로 돌아가기</button></div>';
    openSheet('rows', '산모별 근무 내역', html);
    paintSheetRows();
  }

  /* 만근 판정에 쓰는 그 달 총 근무일수 안내 (산모별 내역 시트 상단) */
  function monthTotalLine() {
    var fd = RULES.fullDays || 20, mt = monthTotal();
    var who = (monthNo() ? monthNo() + '월 ' : '이 달 ') + '총 ' + mt + '일';
    if (S.manual.full) return who + ' · 만근수당 직접 입력';
    if (!S.autoFull) return who + ' · 만근 자동 끔';
    return who + (mt >= fd ? ' → 만근수당 ' + won(RULES.fullAmount || 50000) + ' 지급' : ' → 만근 ' + fd + '일 미달');
  }

  /* 급여 일수에서 뺀 칸 안내 — `카드 등으로 적힌 2일은 급여에서 뺐습니다 — 선지혜(카드) 1일 · 선지혜(실근무X) 1일` */
  function excludedLine() {
    if (!S.excluded || !S.excluded.days) return '';
    var list = S.excluded.list || [], by = S.excluded.byMother || {}, seen = {}, parts = [];
    list.forEach(function (x) {
      var k = (x.mother || '') + '|' + (x.tag || '카드');
      seen[k] = (seen[k] || 0) + 1;
    });
    for (var k in seen) { var p = k.split('|'); parts.push(p[0] + '(' + p[1] + ') ' + seen[k] + '일'); }
    if (!parts.length) for (var nm in by) parts.push(nm + '(카드) ' + by[nm] + '일');
    return '<span class="shBrk">카드 등으로 적힌 ' + S.excluded.days + '일은 급여에서 뺐습니다 — ' + esc(parts.join(' · ')) + '</span>';
  }

  function paintSheetRows() {
    var box = $('shRows');
    if (!box) return;
    if (!S.rows.length) {
      box.innerHTML = '<div class="empty" style="padding:14px 0">아직 산모가 없습니다. [+ 산모 추가]로 적어 주세요.</div>' + excludedLine();
    } else {
      box.innerHTML = S.rows.map(function (r, i) {
        return '<div class="shRow" data-i="' + i + '">' +
          '<input class="m-mother" list="motherList" value="' + esc(r.mother) + '" placeholder="산모 이름" autocomplete="off">' +
          '<input class="m-days num" inputmode="numeric" value="' + (Number(r.days) || '') + '" placeholder="일수" aria-label="일수">' +
          '<input class="m-rate num" inputmode="numeric" value="' + inMoney(r.rate) + '" placeholder="차비" aria-label="차비단가">' +
          '<button class="del" data-del="' + i + '" aria-label="줄 지우기">✕</button>' +
          carryLine(r) + '</div>';
      }).join('') + excludedLine();
    }
    paintSheetSum();
  }

  /* 줄 아래 이월 안내 — `이월 11월 8일 + 12월 6일 = 14일` */
  function carryLine(r) {
    if (!Number(r.daysPrev) || !r.prev || !r.prev.length) return '';
    if (r.touched) return '<span class="shBrk">일수 직접 수정 (' + (Number(r.days) || 0) + '일)</span>';
    var parts = [];
    r.prev.forEach(function (p) {
      parts.push(Number(String(p.month).slice(5, 7)) + '월 ' + p.days + '일');
    });
    var mn = Number(String(S.month || '').slice(5, 7));
    if (mn) parts.push(mn + '월 ' + (Number(r.daysMonth) || 0) + '일');
    return '<span class="shBrk">이월 ' + parts.join(' + ') + ' = ' + (Number(r.days) || 0) + '일</span>';
  }

  function paintSheetSum() {
    var el = $('shSum');
    if (!el) return;
    var days = rowDays(), tr = rowTrans();
    var prevSum = 0;
    S.rows.forEach(function (r) { prevSum += Number(r.daysPrev) || 0; });
    var bits = ['<b>' + days + '일</b>' + (prevSum ? ' (이월 ' + prevSum + '일 포함)' : '')];
    if (S.rows.length) bits.push('산모 <b>' + S.rows.length + '명</b>');
    bits.push('기본급 <b>' + won(S.base) + '</b>');
    bits.push('차비 <b>' + won(tr) + '</b>');
    if (S.full) bits.push('만근 <b>' + won(S.full) + '</b>');
    bits.push('실수령 <b>' + won(totals().net) + '</b>');
    el.innerHTML = bits.join(' · ');
  }

  function addRow(mother, days, rate, cls, region, start, end, daysMonth, daysPrev, prev) {
    var nm = String(mother || '').trim();
    /* 같은 산모가 이미 있으면 줄을 더 만들지 않고 일수만 맞춥니다
       (오늘앱은 초안과 링크를 함께 넘기므로 두 번 들어올 수 있습니다). */
    if (nm) {
      for (var i = 0; i < S.rows.length; i++) {
        if (String(S.rows[i].mother || '').trim() === nm) {
          var d = Number(days) || 0;
          if (d > (Number(S.rows[i].days) || 0)) S.rows[i].days = d;
          if (rate !== undefined && rate !== null && rate !== '') S.rows[i].rate = Number(rate);
          return S.rows[i];
        }
      }
    }
    var row = {
      mother: mother || '', days: Number(days) || 0,
      daysMonth: Number(daysMonth) || 0, daysPrev: Number(daysPrev) || 0, prev: prev || [],
      touched: false,
      rate: (rate === undefined || rate === null || rate === '') ? (RULES.transDefault || 5000) : Number(rate),
      cls: cls || '', region: region || '', start: start || '', end: end || ''
    };
    S.rows.push(row);
    return row;
  }

  /* ---------- 소득세 시트 ---------- */
  function openTax() {
    if (editingCell) commitEdit();
    var opt = function (v, title, sub) {
      return '<label class="' + (S.taxMode === v ? 'on' : '') + '"><input type="radio" name="taxmode" value="' + v + '"' +
        (S.taxMode === v ? ' checked' : '') + '><span>' + title + '<small>' + sub + '</small></span></label>';
    };
    var html = '<div class="optList" id="taxOpts">' +
      opt('total', '3.3% 자동', '지급합계 기준 (부가서비스 포함) — 보통 이 값입니다') +
      opt('notextra', '3.3% 자동 · 부가서비스 제외', '부가서비스(지정비)를 뺀 금액의 3.3%') +
      opt('manual', '직접 입력', '세금을 직접 적습니다') +
      '</div>';
    html += '<div class="shLine">소득세 <input id="shTax" class="num" inputmode="numeric" value="' + inMoney(S.tax) + '"' +
      (S.taxMode === 'manual' ? '' : ' disabled') + '> 원</div>';
    html += '<div class="shSum" id="shTaxSum"></div>';
    html += '<div class="shBtns"><button class="go" data-sheet-close>확인</button></div>';
    openSheet('tax', '소득세 계산 방식', html);
    paintTaxSum();
  }

  function paintTaxSum() {
    var el = $('shTaxSum');
    if (!el) return;
    var t = totals();
    el.innerHTML = '지급합계 <b>' + won(t.pay) + '</b> · 공제합계 <b>' + won(t.ded) + '</b> · 실수령액 <b>' + won(t.net) + '</b>';
  }

  /* ---------- 근무기간·귀속월 시트 ---------- */
  function openPeriod() {
    if (editingCell) commitEdit();
    var html = '';
    html += '<div class="shLine">시작 <input id="shFrom" type="date" value="' + (S.from || '') + '" aria-label="근무 시작"></div>';
    html += '<div class="shLine">종료 <input id="shTo" type="date" value="' + (S.to || '') + '" aria-label="근무 종료"></div>';
    html += '<p class="histReset">비워 두면 명세표에 기간이 표시되지 않습니다.</p>';
    html += '<div class="shBtns"><button class="soft" data-sheet-close>취소</button><button class="go" id="shPeriodOk">확인</button></div>';
    openSheet('period', '근무기간', html);
  }

  function openMonth() {
    if (editingCell) commitEdit();
    var html = '';
    html += '<div class="shLine">귀속월 <input id="shMonth" type="month" value="' + (S.month || thisMonth()) + '" aria-label="귀속월"></div>';
    html += '<div class="shLine"><button class="mini" id="shMonthThis">이번 달</button><button class="mini" id="shMonthPrev">지난 달</button></div>';
    html += '<div class="shBtns"><button class="soft" data-sheet-close>취소</button><button class="go" id="shMonthOk">확인</button></div>';
    openSheet('month', '귀속월', html);
  }

  /* ---------- 근무표에서 불러오기 ---------- */
  var prefillBusy = false;
  function doPrefill(opts) {
    opts = opts || {};
    var name = ($('f-name').value || S.name || '').trim();
    if (!name) { toast('관리사 성명을 먼저 적어 주세요.'); $('f-name').focus(); return Promise.resolve(false); }
    if (OFFLINE) { toast('서버에 연결되지 않아 근무표를 불러올 수 없습니다.'); return Promise.resolve(false); }
    if (prefillBusy) return Promise.resolve(false);
    prefillBusy = true;
    $('btnPrefill').disabled = true;
    $('loadState').textContent = '불러오는 중…';
    var month = $('f-month').value || S.month || thisMonth();
    return api('prefill', { name: name, month: month }).then(function (r) {
      prefillBusy = false;
      $('btnPrefill').disabled = false;
      if (!r || !r.ok) {
        if (r && r.error === 'need_login') { toast('로그인이 풀렸습니다. 다시 열어 주세요.'); lock(); return false; }
        var why;
        if (r && r.error === 'no_caregiver') why = '근무표(' + (r.sheet || (Number(month.slice(5, 7)) + '월근무표')) + ')에 그 이름이 없습니다. 표에 직접 적어 주세요.';
        else if (r && r.error === 'no_schedule_sheet') why = (r.sheet || '') + '가 아직 없습니다. 표에 직접 적어 주세요.';
        else why = '불러오지 못했습니다. (' + ((r && r.error) || '오류') + ')';
        $('loadState').textContent = why;
        return false;
      }
      applyPrefill(r, opts);
      return true;
    }).catch(function () {
      prefillBusy = false;
      $('btnPrefill').disabled = false;
      $('loadState').textContent = '불러오지 못했습니다. 연결을 확인해 주세요.';
      return false;
    });
  }

  function applyPrefill(r, opts) {
    opts = opts || {};
    var rateArg = Number(digits(opts.rate)) || 0;
    S.daily = rateArg || Number(r.rules && r.rules.daily) || 110000;
    RULES = {
      daily: S.daily,
      fullDays: Number(r.rules && r.rules.fullDays) || 20,
      fullAmount: Number(r.rules && r.rules.fullAmount) || 50000,
      transDefault: Number(r.rules && r.rules.transDefault) || 5000,
      taxRate: Number(r.rules && r.rules.taxRate) || 0.033
    };
    if (r.rules && r.rules.annualPref) S.annual = Number(r.rules.annualPref) || 0;

    S.rows = (r.rows || []).map(function (x) {
      return {
        mother: x.mother, days: Number(x.days) || 0, rate: Number(x.transRate) || 0,
        daysMonth: Number(x.daysMonth) || 0, daysPrev: Number(x.daysPrev) || 0, prev: x.prev || [],
        cardDays: Number(x.cardDays) || 0,
        touched: false,
        cls: [x.regionClass, x.careClass ? '관리사 ' + x.careClass : ''].filter(Boolean).join(' · '),
        region: x.region || '', start: x.start || '', end: x.end || ''
      };
    });

    /* 만근 판정용 그 달 총 근무일수 — 서버가 알려 준 값(없으면 표 일수로 판정) */
    S.monthlyDays = (r.monthlyDays === undefined || r.monthlyDays === null || isNaN(Number(r.monthlyDays)))
      ? null : Number(r.monthlyDays);

    /* 근무표에서 급여 일수에서 뺀 날 (카드·실근무X 등) — 계산에는 넣지 않고 화면에만 참고로 적습니다 */
    S.excluded = (r.excluded && Number(r.excluded.days)) ? r.excluded : null;

    /* 링크로 넘어온 산모·일수는 표에서 그 줄을 고칩니다. */
    if (opts.mother) {
      var hit = null;
      for (var i = 0; i < S.rows.length; i++) if (S.rows[i].mother === opts.mother) { hit = S.rows[i]; break; }
      if (!hit) addRow(opts.mother, opts.days || 1, null, opts.cls);
      else if (opts.days) hit.days = Number(opts.days);
    }

    if (r.month) S.month = r.month;
    if (r.from) S.from = r.from;
    if (r.to) S.to = r.to;
    S.manual = { base: false, full: false, trans: false };
    S.noteTouched = false;

    recalc();

    var days = rowDays();
    var msg = r.schedule && r.schedule.sheet
      ? r.schedule.sheet + ' · ' + days + '일 · 산모 ' + S.rows.length + '명'
      : '근무 기록이 없습니다. 표에 직접 적어 주세요.';
    if (r.carry && r.carry.days) msg += ' · 이월 ' + r.carry.days + '일 포함';
    if (r.monthlyDays !== undefined) msg += ' · ' + (monthNo() ? monthNo() + '월' : '이 달') + ' 총 ' + monthTotal() + '일';
    if (r.unmatched && r.unmatched.length) msg += ' · 관리현황에 없는 산모: ' + r.unmatched.join(', ');
    if (S.excluded) msg += ' · 카드 등 ' + S.excluded.days + '일 제외';
    $('loadState').textContent = msg;
    toast(days ? '근무표에서 ' + days + '일을 채웠습니다.' : '근무 기록이 없습니다.');
    if (sheetKind === 'rows') paintSheetRows();
  }

  /* 오늘앱에서 단일 산모로 들어온 경우 — 기본급은 넘겨받은 일수, 만근은 그 달 전체 일수로 판정합니다. */
  var monthlyBusy = false;
  function syncMonthly() {
    var name = String(S.name || '').trim(), month = S.month || thisMonth();
    if (!name || OFFLINE || !SESS) return Promise.resolve(false);
    if (monthlyBusy) return Promise.resolve(false);
    monthlyBusy = true;
    return api('monthly', { name: name, month: month }).then(function (r) {
      monthlyBusy = false;
      if (!r || !r.ok) return false;
      if (String(r.month || '') !== String(month)) return false;   /* 그새 달이 바뀌었으면 버립니다 */
      S.monthlyDays = Number(r.monthlyDays) || 0;
      var by = r.byMother || {};
      S.rows.forEach(function (x) {
        if (x.daysMonth === undefined || x.daysMonth === null || !x.daysMonth) {
          var inc = Number(by[x.mother]) || 0;
          if (inc) x.daysMonth = inc;
        }
      });
      recalc({ silent: true });
      return true;
    }).catch(function () { monthlyBusy = false; return false; });
  }

  /* ---------- 오늘앱에서 넘어오는 값 (링크 쿼리 · localStorage 초안) ----------
   *  오늘앱(홍대리) 규격:
   *    payslip/?from=today&name=이소원&month=2026-12&start=2026-12-10&end=2026-12-11&days=2&rate=110000&mom=김자운&note=김자운산모님 2일근무 110000*2
   *    localStorage['gn_ps_draft'] = {name, dept, position, month, from, to, hours, base, full, trans,
   *      annual, extra, pension, health, care, employ, tax, taxAuto, taxBase, note, src:'today'}
   */
  function urlParams() {
    var out = {};
    try {
      var q = String(location.search || '').replace(/^\?/, '');
      if (!q) return out;
      q.split('&').forEach(function (kv) {
        var p = kv.split('=');
        if (!p[0]) return;
        out[decodeURIComponent(p[0])] = decodeURIComponent((p[1] || '').replace(/\+/g, ' '));
      });
    } catch (e) {}
    return out;
  }
  function isDate(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); }
  function readTodayDraft() {
    try {
      var raw = localStorage.getItem(K_TODAY);
      if (!raw) return null;
      var d = JSON.parse(raw);
      return (d && typeof d === 'object') ? d : null;
    } catch (e) { return null; }
  }
  function takeTodayDraft() {   /* 한 번 쓰고 지웁니다 — 지난 값이 다음에 되살아나지 않게 */
    var d = readTodayDraft();
    if (d) { try { localStorage.removeItem(K_TODAY); } catch (e) {} }
    return d;
  }
  /* 비고에서 산모·일수를 되살립니다. 예) "김자운산모님 2일근무 110000*2" */
  function rowsFromNote(note) {
    var out = [];
    String(note || '').split('/').forEach(function (part) {
      var m = part.match(/([^\s()]+)산모님(?:\s*\(([^)]*)\))?\s*(\d+)\s*일근무/);
      if (!m) return;
      out.push({ mother: m[1].trim(), days: Number(m[3]) || 0 });
    });
    return out;
  }

  var params = urlParams(), pendingParams = null;
  function hasLinkParams(p) {
    return !!(p && (p.name || p.mom || p.month || p.days || p.rate || p.start || p.end || p.note));
  }

  function afterLogin() {
    if (!pendingParams) return;
    var p = pendingParams;
    pendingParams = null;

    if (p.name) S.name = p.name;
    if (p.month) S.month = p.month;
    if (p.position) S.position = p.position;
    if (p.rate && Number(digits(p.rate))) S.daily = Number(digits(p.rate));
    if (p.start) S.from = p.start;
    if (p.end) S.to = p.end;
    if (!p.start && isDate(p.from)) S.from = p.from;
    if (!p.end && isDate(p.to)) S.to = p.to;
    if (p.note) { S.note = p.note; S.noteTouched = true; }

    var mom = p.mom || p.mother || '';
    var daysN = Number(digits(p.days)) || 0;
    /* 오늘앱(from=today)에서 온 값은 넘겨받은 그대로 먼저 채웁니다.
       이 달 근무표 전체로 다시 채우려면 [불러오기]를 누르거나 auto=1 로 엽니다. */
    var auto = (p.auto === '1') || (p.auto !== '0' && p.from !== 'today');
    if (!auto) {
      /* 오늘앱이 넘긴 산모·일수로 표를 다시 만들었으니 금액은 표·규칙대로 계산합니다. */
      if (mom || daysN) {
        S.manual = { base: false, full: false, trans: false };
        addRow(mom, daysN);
      }
      recalc();
      if (mom && !rowDays()) {
        /* 오늘앱이 '0일'로 넘겨준 경우(종료 탭 이월·예정 산모) — 근무표에서 한 번 찾아 채웁니다 */
        $('loadState').textContent = '근무표에서 ' + mom + ' 근무일수를 찾는 중…';
        doPrefill({ mother: mom, days: 0 }).then(function (ok) {
          if (ok && rowDays()) { toast('근무표에서 ' + rowDays() + '일을 채웠습니다.'); return; }
          $('loadState').textContent = mom + ' 근무일수를 찾지 못했습니다 · 기본급 칸의 회색 글씨를 눌러 일수를 적어 주세요';
          toast('근무일수를 찾지 못했습니다. 기본급 칸의 회색 글씨를 눌러 적어 주세요.');
        });
      } else {
        $('loadState').textContent = '오늘앱 값으로 채웠습니다 · [불러오기]는 이 달 전체';
        /* 만근수당은 넘겨받은 일수가 아니라 **그 달 전체 근무일수**로 판정합니다 */
        syncMonthly().then(function (ok) {
          if (!ok) return;
          $('loadState').textContent = '오늘앱 값으로 채웠습니다 · ' +
            (monthNo() ? monthNo() + '월' : '이 달') + ' 총 ' + monthTotal() + '일';
        });
      }
      return;
    }
    doPrefill({ mother: mom, days: daysN, rate: p.rate }).then(function (ok) {
      if (!ok && (mom || daysN)) { addRow(mom, daysN); recalc(); }
      if (p.note) { S.note = p.note; S.noteTouched = true; paint(); }
    });
  }

  /* ---------- 저장·이력 ---------- */
  function collect() {
    return {
      name: S.name, dept: S.dept, position: S.position, month: S.month,
      from: S.from, to: S.to, hours: S.hours,
      base: S.base, full: S.full, trans: S.trans, annual: S.annual, extra: S.extra,
      pension: S.pension, health: S.health, care: S.care, employ: S.employ, tax: S.tax,
      taxAuto: S.taxMode !== 'manual', taxBase: S.taxMode === 'notextra' ? 'notextra' : 'total',
      note: S.note, daily: S.daily, days: rowDays(),
      monthlyDays: (S.monthlyDays === null || S.monthlyDays === undefined) ? null : Number(S.monthlyDays),
      rows: S.rows.map(function (r) {
        return {
          mother: r.mother, days: Number(r.days) || 0, transRate: Number(r.rate) || 0,
          trans: (Number(r.days) || 0) * (Number(r.rate) || 0), region: r.region || '', cls: r.cls || '',
          daysMonth: Number(r.daysMonth) || 0, daysPrev: Number(r.daysPrev) || 0, prev: r.prev || []
        };
      }),
      ui: 'v3', noteTouched: !!S.noteTouched, autoFull: !!S.autoFull
    };
  }

  function fill(d) {
    blank(true);
    S.name = d.name || '';
    S.dept = d.dept || '가온누리';
    S.position = d.position || '산모신생아건강관리사';
    S.month = d.month || thisMonth();
    S.from = d.from || '';
    S.to = d.to || '';
    S.hours = d.hours || '';
    ['base', 'full', 'trans', 'annual', 'extra', 'pension', 'health', 'care', 'employ', 'tax'].forEach(function (k) {
      S[k] = Number(digits(d[k])) || 0;
    });
    S.note = d.note || '';
    S.taxMode = d.taxAuto === false ? 'manual' : (d.taxBase === 'notextra' ? 'notextra' : 'total');
    if (d.daily) S.daily = Number(d.daily) || S.daily;
    if (d.rows && d.rows.length) {
      S.rows = d.rows.map(function (x) {
        return {
          mother: x.mother, days: Number(x.days) || 0, rate: Number(x.transRate) || 0,
          cls: x.cls || '', region: x.region || ''
        };
      });
    }
    if (d.autoFull === false) S.autoFull = false;
    if (d.monthlyDays !== undefined && d.monthlyDays !== null) S.monthlyDays = Number(d.monthlyDays) || 0;
    if (d.rows && d.rows.length) {
      S.rows.forEach(function (r, i) {
        var x = d.rows[i] || {};
        if (x.daysMonth !== undefined) r.daysMonth = Number(x.daysMonth) || 0;
        if (x.daysPrev !== undefined) r.daysPrev = Number(x.daysPrev) || 0;
        if (x.prev) r.prev = x.prev;
      });
    }
    S.noteTouched = !!(S.note && S.note !== buildNote());
    syncManualFlags();
    paint();
  }

  /* 저장된 금액이 표·규칙대로 계산한 값과 같으면 자동 상태로 둡니다(다시 계산해도 그대로). */
  function syncManualFlags() {
    var days = rowDays(), daily = Number(S.daily) || 110000;
    var autoFull = (S.autoFull && monthTotal() >= (RULES.fullDays || 20)) ? (RULES.fullAmount || 50000) : 0;
    S.manual = {
      base: Number(S.base) !== days * daily,
      full: Number(S.full) !== autoFull,
      trans: Number(S.trans) !== rowTrans()
    };
    if (S.manual.full) S.autoFull = false;
  }

  function save() {
    if (editingCell) commitEdit();
    if (!S.name) { toast('성명을 먼저 적어 주세요.'); $('f-name').focus(); return; }
    if (OFFLINE) { toast('서버에 연결되지 않아 이력에 저장하지 못했습니다.'); return; }
    if (!SESS) { toast('다시 열어 주세요(로그인이 풀렸습니다).'); lock(); return; }
    var d = collect();
    $('btnSave').disabled = true;
    $('saveState').textContent = '저장 중…';
    api('history.save', { id: CUR_ID || '', data: d }).then(function (r) {
      $('btnSave').disabled = false;
      if (!r || !r.ok) {
        $('saveState').textContent = '';
        if (r && r.error === 'need_login') { toast('로그인이 풀렸습니다. 다시 열어 주세요.'); lock(); return; }
        toast('저장하지 못했습니다. (' + ((r && r.error) || '오류') + ')');
        return;
      }
      CUR_ID = r.id;
      $('saveState').textContent = r.id + ' · ' + (r.saved === 'updated' ? '수정 저장' : '새로 저장') + ' · 실수령 ' + won(r.totals.net);
      toast(r.saved === 'updated' ? '수정해서 저장했습니다.' : '이력에 저장했습니다.');
      if (!$('history').classList.contains('hidden')) loadHistory();
    }).catch(function () {
      $('btnSave').disabled = false;
      $('saveState').textContent = '';
      toast('저장하지 못했습니다. 연결을 확인해 주세요.');
    });
  }

  function loadHistory() {
    if (OFFLINE) { $('histList').innerHTML = '<div class="empty">서버에 연결되지 않아 이력을 볼 수 없습니다.</div>'; return; }
    var q = $('h-q').value.trim(), m = $('h-month').value || '';
    $('histList').innerHTML = '<div class="empty">불러오는 중…</div>';
    api('history.list', { q: q, month: m }).then(function (r) {
      if (!r || !r.ok) { $('histList').innerHTML = '<div class="empty">이력을 불러오지 못했습니다.</div>'; return; }
      if (!r.items.length) { $('histList').innerHTML = '<div class="empty">아직 저장한 명세서가 없습니다.</div>'; return; }
      $('histList').innerHTML = r.items.map(function (it) {
        var meta = (it.month || '') + (it.note ? ' · ' + it.note : '') + ' · ' + (it.created || '').slice(0, 10);
        return '<div class="hrow" data-id="' + esc(it.id) + '">' +
          '<div class="who">' + esc(it.name) + '</div>' +
          '<div class="meta">' + esc(meta) + '</div>' +
          '<div class="amt">' + Number(it.net).toLocaleString('ko-KR') + '원</div>' +
          '<div class="ops"><button class="mini" data-load="' + esc(it.id) + '">불러오기</button>' +
          '<button class="mini" data-del="' + esc(it.id) + '">삭제</button></div></div>';
      }).join('') + '<div class="empty" style="padding:10px 0 2px">' + r.total + '건</div>';
    }).catch(function () {
      $('histList').innerHTML = '<div class="empty">이력을 불러오지 못했습니다.</div>';
    });
  }

  function loadOne(id) {
    api('history.get', { id: id }).then(function (r) {
      if (!r || !r.ok) { toast('불러오지 못했습니다.'); return; }
      fill(r.item.data || r.item);
      CUR_ID = r.item.id;
      $('history').classList.add('hidden');
      $('saveState').textContent = r.item.id + ' · ' + (r.item.created || '') + ' 에 만든 명세서';
      toast('불러왔습니다. 눌러서 고치고 다시 저장할 수 있습니다.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }).catch(function () { toast('불러오지 못했습니다.'); });
  }

  function delOne(id) {
    if (!confirm('이 이력을 지울까요?\n' + id + '\n(되돌릴 수 없습니다)')) return;
    api('history.delete', { id: id }).then(function (r) {
      if (!r || !r.ok) { toast('지우지 못했습니다.'); return; }
      if (CUR_ID === id) { CUR_ID = ''; $('saveState').textContent = ''; }
      toast('지웠습니다.');
      loadHistory();
    }).catch(function () { toast('지우지 못했습니다.'); });
  }

  /* ---------- 이미지 ---------- */
  function snap() {
    if (editingCell) commitEdit();
    var src = slipEl();
    var clone = src.cloneNode(true);
    clone.classList.remove('hidden');
    clone.classList.add('capture');
    /* 편집 힌트·작은 안내는 이미지에서 뺍니다 */
    Array.prototype.forEach.call(clone.querySelectorAll('.hint, .sub'), function (n) { n.parentNode.removeChild(n); });
    Array.prototype.forEach.call(clone.querySelectorAll('[data-empty]'), function (n) { n.removeAttribute('data-empty'); });
    Array.prototype.forEach.call(clone.querySelectorAll('.editing'), function (n) { n.classList.remove('editing'); });
    Array.prototype.forEach.call(clone.querySelectorAll('input'), function (n) { if (n.parentNode) n.parentNode.removeChild(n); });

    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:-10000px;top:0;padding:0;background:#ffffff;z-index:-1';
    box.appendChild(clone);
    document.body.appendChild(box);
    var w = Math.ceil(box.getBoundingClientRect().width) || 722;
    var h = Math.ceil(box.getBoundingClientRect().height) || 600;
    return html2canvas(box, {
      scale: 2, width: w, height: h, windowWidth: 820,
      backgroundColor: '#ffffff', useCORS: true, logging: false
    }).then(function (canvas) {
      document.body.removeChild(box);
      return canvas;
    }).catch(function (e) {
      try { document.body.removeChild(box); } catch (x) {}
      throw e;
    });
  }

  function fileName() {
    var nm = (S.name || '명세서').trim().replace(/[\\/:*?"<>|]/g, '');
    var m = (S.month || thisMonth()).replace('-', '');
    return '급여명세서_' + nm + '_' + m + '.png';
  }

  function shareTitle() {
    return '급여명세서 ' + (S.name || '') + ' ' + monthText(S.month || thisMonth());
  }

  /* ---------- PNG 만들기 (한 번 만들면 같은 내용은 다시 쓰지 않습니다) ---------- */
  var pngCache = { sig: '', blob: null, busy: null, url: '' };
  var warmTimer = null;

  function pngSig() { return JSON.stringify(collect()); }

  function toBlob(canvas) {
    return new Promise(function (res, rej) {
      canvas.toBlob(function (b) { b ? res(b) : rej(new Error('png')); }, 'image/png');
    });
  }

  function makePng() {
    if (pngCache.busy) return pngCache.busy;
    var sig = pngSig();
    pngCache.busy = snap().then(function (canvas) {
      pngCache.w = canvas.width; pngCache.h = canvas.height;   // v3.5: 카톡 카드에 넘길 이미지 크기
      return toBlob(canvas);
    }).then(function (blob) {
      pngCache.busy = null; pngCache.sig = sig; pngCache.blob = blob;
      return blob;
    }).catch(function (e) {
      pngCache.busy = null;
      throw e;
    });
    return pngCache.busy;
  }

  function getPng() {
    if (pngCache.blob && pngCache.sig === pngSig()) return Promise.resolve(pngCache.blob);
    return makePng().then(function (b) {
      return pngCache.sig === pngSig() ? b : getPng();
    });
  }

  /* 입력이 잠깐 멈추면 미리 만들어 둡니다 — [카톡으로 보내기] 누를 때 바로 공유되도록 */
  function prewarm() {
    clearTimeout(warmTimer);
    warmTimer = setTimeout(function () {
      if (editingCell) return;
      /* 값을 입력하는 중에는 만들지 않습니다(휴대폰에서 입력이 끊기지 않게) */
      var ae = document.activeElement;
      if (ae && ae.closest && ae.closest('#slip')) return;
      if (!S.name && !rowDays() && !totals().pay) return;
      getPng().catch(function () {});
    }, 1500);
  }

  /* blob 을 파일로 내려받습니다 — PC는 [다운로드] 폴더, 휴대폰은 갤러리(다운로드)에 바로 저장됩니다.
   *  v3.5.3(2026-12-11 예찬님 지시): 휴대폰에서도 미리보기 시트를 거치지 않고 `a.download` 로 곧바로 저장합니다. */
  function downloadPng(blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = fileName(); a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    try { a.click(); } catch (e) {}
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 6000);
  }

  /* [PNG 저장] — PC·휴대폰 모두 카톡 시트 없이 곧바로 저장합니다. (v3.5.3, 2026-12-11 예찬님 지시) */
  function savePng() {
    var btn = $('btnPng');
    if (btn && btn.disabled) return;
    if (btn) btn.disabled = true;
    toast('이미지를 만드는 중…');
    getPng().then(function (blob) {
      if (btn) btn.disabled = false;
      downloadPng(blob);
      toast(isTouchDevice() ? 'PNG를 저장했습니다 · 갤러리(다운로드)에서 확인하세요' : 'PNG 파일을 저장했습니다. (다운로드 · 갤러리)');
      logCopy_('png');   /* v3.9: 복사·공유·저장 이력 */
    }).catch(function () {
      if (btn) btn.disabled = false;
      toast('이미지를 만들지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
    });
  }

  /* ---------- 카톡으로 보내기 — 링크·피드 카드 없이 명세표 PNG 이미지만 내보냅니다 (v3.6.2, 2026-12-18 예찬님 지시)
   *  · Web Share API(`navigator.share({ files: [file] })`)로 순수 이미지 파일 1장만 공유합니다.
   *  · 캐시(`pngCache`)가 이미 준비돼 있으면 클릭 틱 안에서 바로 호출해 사용자 제스처가 풀리지 않게 합니다.
   *  · Web Share를 지원하지 않는 PC 등에서는 이미지 미리보기 시트(`openImgSheet`)로 안전하게 넘어갑니다. */
  function shareFileFromBlob(blob) {
    return new File([blob], fileName(), { type: 'image/png', lastModified: Date.now() });
  }

  function invokeWebShare(blob, onDone, onFallback) {
    try {
      var file = shareFileFromBlob(blob);
      navigator.share({ files: [file] }).then(function () {
        if (onDone) onDone();
      }).catch(function (err) {
        if (err && err.name === 'AbortError') { if (onDone) onDone(true); return; }
        if (onFallback) onFallback();
      });
    } catch (e) {
      if (onFallback) onFallback();
    }
  }

  /* [카톡으로 보내기] — 링크 없이 명세표 이미지만 내보냅니다 */
  var shareOpening = false;
  function startShare() {
    if (editingCell) commitEdit();
    if (shareOpening) return;
    var btn = $('btnShare');
    var cached = !!(pngCache.blob && pngCache.sig === pngSig());
    if (cached && shareSupported()) {
      var cachedBlob = pngCache.blob;
      shareOpening = true;
      if (btn) btn.disabled = true;
      invokeWebShare(cachedBlob, function (aborted) {
        shareOpening = false;
        if (btn) btn.disabled = false;
        if (!aborted) { toast('명세표 이미지를 보냈습니다.'); logCopy_('share'); }
      }, function () {
        shareOpening = false;
        if (btn) btn.disabled = false;
        openImgSheet(cachedBlob, '카톡으로 바로 보내지 못했습니다. [카톡으로 보내기]를 다시 누르거나 이미지를 길게 눌러 보내 주세요.');
      });
      return;
    }
    shareOpening = true;
    if (btn) btn.disabled = true;
    if (!cached) toast('이미지를 만드는 중…');
    getPng().then(function (blob) {
      if (!shareSupported()) {
        shareOpening = false;
        if (btn) btn.disabled = false;
        openImgSheet(blob, '이 기기는 카톡 바로 보내기를 지원하지 않습니다. 아래 이미지를 길게 눌러 저장·공유하거나 [PNG로 저장]을 눌러 주세요.');
        return;
      }
      invokeWebShare(blob, function (aborted) {
        shareOpening = false;
        if (btn) btn.disabled = false;
        if (!aborted) { toast('명세표 이미지를 보냈습니다.'); logCopy_('share'); }
      }, function () {
        shareOpening = false;
        if (btn) btn.disabled = false;
        openImgSheet(blob, '이미지가 준비됐습니다. [카톡으로 보내기]를 한 번 더 누르거나 이미지를 길게 눌러 보내 주세요.');
      });
    }).catch(function () {
      shareOpening = false;
      if (btn) btn.disabled = false;
      toast('이미지를 만들지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
    });
  }

  /* ---------- 기기 판별·Web Share 지원 확인 ---------- */
  /* `?touch=1` 이면 휴대폰과 같은 저장·공유 화면(미리보기)을 PC에서도 확인합니다 — 규격 확인용 */
  var FORCE_TOUCH = /(?:^|[?&])touch=1(?:&|$)/.test(String(location.search || ''));
  function isTouchDevice() {
    if (FORCE_TOUCH) return true;
    try { return !!(window.matchMedia && window.matchMedia('(pointer:coarse)').matches); } catch (e) { return false; }
  }

  function shareSupported() {
    try {
      if (!navigator.share || !navigator.canShare || !window.File) return false;
      var probe = new File([new Uint8Array([137, 80, 78, 71])], 'p.png', { type: 'image/png' });
      return !!navigator.canShare({ files: [probe] });
    } catch (e) { return false; }
  }

  function sharePng() { startShare(); }

  /* ---------- v3.9: 복사·공유·저장 이력 기록 — 실패해도 사용자의 복사·공유 동작은 막지 않습니다 ---------- */
  function logCopy_(op) {
    if (OFFLINE || !SESS) return;
    try {
      var t = totals();
      api('logCopy', {
        op: op, name: S.name || '', month: S.month || '', period: periodText(),
        note: S.note || '', pay: Number(t.pay) || 0, net: Number(t.net) || 0
      }).catch(function () {});
    } catch (e) {}
  }

  /* ---------- 복사 (PC — 이미지 클립보드) ---------- */
  function canClipboardImage() {
    /* 휴대폰은 write가 성공으로 떠도 붙여넣기가 안 되는 경우가 많아 클립보드를 쓰지 않습니다 */
    if (isTouchDevice()) return false;
    try {
      if (!(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem)) return false;
      if (typeof window.ClipboardItem.supports === 'function') return !!window.ClipboardItem.supports('image/png');
      return true;
    } catch (e) { return false; }
  }

  function copyFallback(kind) {
    toast(kind === 'unsupported'
      ? '휴대폰에서는 클립보드 이미지 붙여넣기가 잘 안 됩니다. 카톡으로 바로 보냅니다.'
      : '클립보드 복사가 막혔습니다. 카톡으로 바로 보내거나 미리보기에서 길게 눌러 저장합니다.');
    if (shareSupported()) { sharePng(true); return; }
    getPng().then(function (blob) {
      openImgSheet(blob, '아래 이미지를 길게 눌러 [이미지 저장]·[공유]를 쓸 수 있습니다. 카톡으로 보내려면 [카톡으로 보내기]를 누르세요.');
    }).catch(function () { toast('이미지를 만들지 못했습니다.'); });
  }

  function copyPng() {
    var btn = $('btnCopy');
    if (btn.disabled) return;
    if (!canClipboardImage()) { copyFallback('unsupported'); return; }
    btn.disabled = true;
    toast('이미지를 복사하는 중…');
    var p = getPng();
    var write;
    try {
      write = navigator.clipboard.write([new ClipboardItem({ 'image/png': p })]);
    } catch (e) {
      write = p.then(function (blob) {
        return navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      });
    }
    write.then(function () {
      btn.disabled = false;
      toast('복사했습니다. 카톡·슬랙에 붙여넣으세요.');
      logCopy_('copy');   /* v3.9: 복사·공유·저장 이력 */
    }).catch(function () {
      btn.disabled = false;
      copyFallback('fail');
    });
  }

  /* ---------- 정식 이미지 미리보기 시트 (화면 안 <img> · 길게 눌러 저장/공유) ----------
   *  blob:/data: 주소를 window.open·location.href 로 **열지 않습니다**.
   *  (그렇게 넘기면 Android WebView·인앱 브라우저가 "열 수 있는 앱이 없습니다"를 띄웁니다) */
  function blobToDataUrl(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result || '')); };
      fr.onerror = function () { rej(new Error('read')); };
      fr.readAsDataURL(blob);
    });
  }

  function openImgSheet(blob, tip) {
    var wrap = $('imgWrap');
    if (!wrap) return;
    var show = function (dataUrl) {
      var img = $('imgPreview');
      if (img && dataUrl) img.src = dataUrl;
      $('imgTip').textContent = tip || '아래 이미지를 길게 눌러 저장하거나, [PNG로 저장]을 누르면 바로 저장됩니다.';
      $('imgShare').classList.toggle('hidden', !shareSupported());
      $('imgSave').classList.remove('hidden');   /* v3.5.3: 휴대폰에서도 [PNG로 저장]으로 바로 저장 */
      wrap.classList.remove('hidden');
    };
    if (!blob) { show(''); return; }
    if (isTouchDevice()) {
      /* 화면 안 <img>는 data: 주소가 WebView에서도 가장 잘 보입니다 */
      blobToDataUrl(blob).then(show).catch(function () { show(''); });
      return;
    }
    show(URL.createObjectURL(blob));
  }

  function closeImgSheet() {
    var wrap = $('imgWrap');
    if (!wrap || wrap.classList.contains('hidden')) return;
    wrap.classList.add('hidden');
    var img = $('imgPreview');
    if (img && /^blob:/.test(img.src || '')) { try { URL.revokeObjectURL(img.src); } catch (e) {} }
    if (img) img.removeAttribute('src');
  }

  /* ---------- 목록·규칙 ---------- */
  function loadAdmins() {
    api('admins').then(function (r) {
      if (!r || !r.ok) return;
      $('adminList').innerHTML = (r.admins || []).map(function (a) {
        return '<option value="' + esc(a.n) + '">';
      }).join('');
    }).catch(function () {});
  }

  function loadMothers() {
    api('mothers').then(function (r) {
      if (!r || !r.ok) return;
      var dl = document.createElement('datalist');
      dl.id = 'motherList';
      dl.innerHTML = (r.mothers || []).map(function (m) {
        return '<option value="' + esc(m.n) + '">' + esc(m.region || '') + '</option>';
      }).join('');
      var old = $('motherList');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      document.body.appendChild(dl);
    }).catch(function () {});
  }

  function loadRules() {
    api('rules').then(function (r) {
      if (!r || !r.ok) return;
      RULES = {
        daily: Number(r.rules.daily) || 110000,
        fullDays: Number(r.rules.fullDays) || 20,
        fullAmount: Number(r.rules.fullAmount) || 50000,
        transDefault: Number(r.rules.transDefault) || 5000,
        taxRate: Number(r.rules.taxRate) || 0.033
      };
      if (!S.daily || S.daily === 110000) S.daily = RULES.daily;
      recalc({ silent: true });
    }).catch(function () {});
  }

  /* ---------- 임시 저장 ---------- */
  var draftTimer = null;
  function saveDraft() {
    if (ROLE !== 'admin') return;   /* v3.9: general/hold 는 초안을 남기지 않습니다(빈 기본명세서 원칙) */
    clearTimeout(draftTimer);
    draftTimer = setTimeout(function () {
      try { localStorage.setItem(K_DRAFT, JSON.stringify(collect())); } catch (e) {}
    }, 350);
  }

  function restoreDraft() {
    /* 1) 오늘앱이 써 둔 초안(src:'today') — 확인 없이 바로 반영하고 지웁니다 */
    var td = takeTodayDraft();
    if (td && (td.name || td.base || td.note)) {
      fill(td);
      if (td.src === 'today') {
        var parsed = rowsFromNote(td.note);
        if (parsed.length) {
          parsed.forEach(function (r) { addRow(r.mother, r.days); });
          S.note = td.note || '';
          S.noteTouched = true;
          recalc();
        }
        $('loadState').textContent = '오늘앱 값으로 채웠습니다 · [불러오기]는 이 달 전체';
      }
      return true;
    }
    /* 2) 이 앱에서 쓰던 초안 */
    try {
      var raw = localStorage.getItem(K_DRAFT);
      if (!raw) return false;
      var d = JSON.parse(raw);
      if (!d || (!d.name && !d.base)) return false;
      if (hasLinkParams(params)) return false;   /* 링크로 열었으면 링크가 우선 */
      fill(d);
      return true;
    } catch (e) { return false; }
  }

  /* ---------- v3.9: 복사 이력 (관리자 admin 전용) ---------- */
  var ACTOR_TXT = { admin: '관리자(admin)', general: '일반(general)', hold: '보류(hold)' };
  function actorClass_(a) { return (a === 'admin' || a === 'general' || a === 'hold') ? a : 'general'; }

  function loadCopyLogs() {
    if (ROLE !== 'admin') return;   /* 관리자에게만 보여 줍니다 */
    if (OFFLINE) {
      $('logList').innerHTML = '<div class="empty">서버에 연결되지 않아 복사 이력을 볼 수 없습니다.</div>';
      $('logSum').textContent = '';
      return;
    }
    $('logList').innerHTML = '<div class="empty">불러오는 중…</div>';
    api('copyLogs', { limit: 200 }).then(function (r) {
      if (!r || !r.ok) {
        LOGS = [];
        $('logSum').textContent = '';
        $('logList').innerHTML = '<div class="empty">' +
          (r && r.error === 'forbidden' ? '관리자만 볼 수 있습니다.' : '복사 이력을 불러오지 못했습니다.') + '</div>';
        return;
      }
      LOGS = r.logs || [];
      paintCopyLogs();
    }).catch(function () {
      $('logList').innerHTML = '<div class="empty">복사 이력을 불러오지 못했습니다. 연결을 확인해 주세요.</div>';
    });
  }

  function paintCopyLogs() {
    var cnt = { all: LOGS.length, admin: 0, general: 0, hold: 0 };
    LOGS.forEach(function (x) { if (cnt[x.actor] !== undefined) cnt[x.actor]++; });
    var chips = $('logChips') ? $('logChips').querySelectorAll('.chip') : [];
    Array.prototype.forEach.call(chips, function (c) {
      var a = c.getAttribute('data-actor');
      c.classList.toggle('on', a === LOG_FILTER);
      c.textContent = ({ all: '전체', admin: '관리자(admin)', general: '일반(general)', hold: '보류(hold)' }[a] || a) + ' ' + (cnt[a] || 0);
    });
    var list = LOG_FILTER === 'all' ? LOGS : LOGS.filter(function (x) { return x.actor === LOG_FILTER; });
    $('logSum').textContent = list.length ? (list.length + '건 · 최신순') : '';
    if (!list.length) {
      $('logList').innerHTML = '<div class="empty">' +
        (LOGS.length ? '이 로그인 구분의 기록이 없습니다.' : '아직 복사 이력이 없습니다.<br>명세서를 복사·공유·저장하면 여기에 쌓입니다.') + '</div>';
      return;
    }
    $('logList').innerHTML = list.map(function (x) {
      var ac = actorClass_(x.actor);
      var meta = [];
      if (x.month) meta.push('귀속월 ' + x.month);
      if (x.period) meta.push('근무기간 ' + x.period);
      if (x.note) meta.push(x.note);
      var amt = [];
      if (x.net) amt.push('실수령 ' + Number(x.net).toLocaleString('ko-KR') + '원');
      if (x.pay && x.pay !== x.net) amt.push('지급합계 ' + Number(x.pay).toLocaleString('ko-KR') + '원');
      return '<div class="lrow">' +
        '<div class="l1"><span class="lactor a-' + ac + '">' + esc(ACTOR_TXT[ac] || x.actor || '-') + '</span>' +
        '<span class="lop">' + esc(x.op || '복사') + '</span>' +
        '<span class="ltime">' + esc(x.time || '') + '</span></div>' +
        '<div class="lname">' + esc(x.name || '(이름 없음)') + '</div>' +
        (meta.length ? '<div class="lmeta">' + esc(meta.join(' · ')) + '</div>' : '') +
        (amt.length ? '<div class="lamt">' + esc(amt.join(' · ')) + '</div>' : '') +
        '</div>';
    }).join('');
  }

  /* ---------- 초기화 ---------- */
  function blank(silent) {
    S.dept = '가온누리';
    S.position = '산모신생아건강관리사';
    S.name = '';
    S.month = thisMonth();
    S.from = ''; S.to = ''; S.hours = '';
    S.base = 0; S.full = 0; S.trans = 0; S.annual = 0; S.extra = 0;
    S.pension = 0; S.health = 0; S.care = 0; S.employ = 0; S.tax = 0;
    S.note = '';
    S.rows = [];
    S.excluded = null;
    S.monthlyDays = null;
    S.daily = RULES.daily || 110000;
    S.autoFull = true;
    S.taxMode = 'total';
    S.manual = { base: false, full: false, trans: false };
    S.noteTouched = false;
    CUR_ID = '';
    if ($('saveState')) $('saveState').textContent = '';
    if ($('loadState')) $('loadState').textContent = '';
    if (!silent) paint();
  }

  function boot() {
    blank(true);
    paint();

    /* 상단 미니 바 */
    $('f-name').addEventListener('input', function () {
      S.name = $('f-name').value;
      setVal('name', S.name);
      saveDraft();
    });
    $('f-name').addEventListener('change', function () {
      S.name = $('f-name').value;
      setVal('name', S.name);
    });
    $('f-month').addEventListener('change', function () {
      S.month = $('f-month').value || thisMonth();
      S.monthlyDays = null;
      recalc();
    });
    $('btnPrefill').addEventListener('click', function () { doPrefill(); });
    /* 잘려 보이는 안내 문구는 눌러서 전체를 읽습니다 */
    $('loadState').addEventListener('click', function () {
      if (this.textContent) toast(this.textContent);
    });

    /* 명세표 — 값을 누르면 그 자리에서 고칩니다 */
    slipEl().addEventListener('click', function (e) {
      var opener = e.target.closest ? e.target.closest('[data-open]') : null;
      if (opener) {
        e.preventDefault(); e.stopPropagation();
        if (opener.getAttribute('data-open') === 'rows') openRows(); else openTax();
        return;
      }
      var td = e.target.closest ? e.target.closest('td.ed') : null;
      if (!td) return;
      if (td === editingCell) return;
      beginEdit(td);
    });

    /* 바텀시트 */
    document.addEventListener('click', function (e) {
      var closer = e.target.closest ? e.target.closest('[data-sheet-close]') : null;
      if (closer) { e.preventDefault(); closeSheet(); }
    });
    $('sheetBody').addEventListener('input', function (e) {
      var t = e.target;
      if (sheetKind === 'tax' && t.id === 'shTax') {
        var tv = digits(t.value);
        t.value = tv ? Number(tv).toLocaleString('ko-KR') : '';
        S.tax = Number(tv) || 0;
        S.taxMode = 'manual';
        recalc();
        paintTaxSum();
        return;
      }
      if (sheetKind === 'rows') {
        if (t.id === 'shDaily') {
          var d = digits(t.value);
          t.value = d ? Number(d).toLocaleString('ko-KR') : '';
          S.daily = Number(d) || 0;
          recalc();
          return;
        }
        var row = t.closest ? t.closest('.shRow') : null;
        if (row) {
          var i = Number(row.getAttribute('data-i'));
          if (!S.rows[i]) return;
          if (t.classList.contains('m-mother')) { S.rows[i].mother = t.value; }
          else if (t.classList.contains('m-days')) {
            t.value = t.value.replace(/[^0-9]/g, '');
            S.rows[i].days = Number(t.value) || 0;
            S.rows[i].touched = true;
            var brk = row.querySelector('.shBrk');
            if (brk) brk.textContent = '일수 직접 수정 (' + S.rows[i].days + '일)';
          } else if (t.classList.contains('m-rate')) {
            var rd = digits(t.value);
            t.value = rd ? Number(rd).toLocaleString('ko-KR') : '';
            S.rows[i].rate = Number(rd) || 0;
          }
          recalc();
        }
      }
    });
    $('sheetBody').addEventListener('change', function (e) {
      if (sheetKind === 'rows' && e.target.id === 'shAutoFull') {
        S.autoFull = !!e.target.checked;
        if (S.autoFull) S.manual.full = false;
        recalc();
        return;
      }
      if (sheetKind === 'tax' && e.target.name === 'taxmode') {
        S.taxMode = e.target.value;
        if (S.taxMode !== 'manual') S.tax = Math.round((S.taxMode === 'notextra' ? totals().pay - S.extra : totals().pay) * (RULES.taxRate || 0.033));
        recalc();
        openTax();   /* 선택 표시·직접입력 칸을 다시 그립니다 */
        return;
      }
      if (sheetKind === 'month' && e.target.id === 'shMonth') {
        S.month = e.target.value || S.month;
        S.monthlyDays = null;
        paint();
        return;
      }
      if (sheetKind === 'tax' && e.target.id === 'shTax') {
        S.tax = num(e.target.value);
        S.taxMode = 'manual';
        recalc();
        paintTaxSum();
      }
    });
    $('sheetBody').addEventListener('click', function (e) {
      var t = e.target;
      if (sheetKind === 'period' && t.id === 'shPeriodOk') {
        var a = $('shFrom'), b = $('shTo');
        S.from = (a && a.value) || '';
        S.to = (b && b.value) || '';
        closeSheet();
        recalc();
        toast(periodText() ? '근무기간을 ' + periodText() + '(으)로 적었습니다.' : '근무기간을 비웠습니다.');
        return;
      }
      if (sheetKind === 'month') {
        if (t.id === 'shMonthThis' || t.id === 'shMonthPrev') {
          var d = new Date();
          if (t.id === 'shMonthPrev') d.setMonth(d.getMonth() - 1);
          var m = d.getFullYear() + '-' + pad2(d.getMonth() + 1);
          var inp = $('shMonth'); if (inp) inp.value = m;
          S.month = m;
          paint();
          return;
        }
        if (t.id === 'shMonthOk') {
          var mi = $('shMonth');
          if (mi && mi.value && mi.value !== S.month) { S.month = mi.value; S.monthlyDays = null; }
          closeSheet();
          paint();
          saveDraft();
          if (S.name) toast('귀속월을 ' + S.month + '(으)로 바꿨습니다. [불러오기]를 누르면 그 달 근무표로 다시 채웁니다.');
          return;
        }
      }
      if (sheetKind === 'rows') {
        if (t.id === 'shAdd') {
          S.rows.push({ mother: '', days: 0, rate: RULES.transDefault || 5000, cls: '', region: '' });
          paintSheetRows();
          var inputs = $('shRows').querySelectorAll('.shRow');
          var last = inputs[inputs.length - 1];
          if (last) { var mi = last.querySelector('.m-mother'); if (mi) mi.focus(); }
          recalc();
          return;
        }
        var del = t.getAttribute && t.getAttribute('data-del');
        if (del !== null && del !== undefined) {
          S.rows.splice(Number(del), 1);
          paintSheetRows();
          recalc();
          return;
        }
        if (t.id === 'shReset') {
          e.preventDefault();
          S.manual = { base: false, full: false, trans: false };
          S.autoFull = true;
          recalc();
          var chk = $('shAutoFull'); if (chk) chk.checked = true;
          paintSheetRows();
          toast('표·규칙대로 다시 계산했습니다.');
          return;
        }
      }
    });

    /* 이력 */
    $('btnHistory').addEventListener('click', function () {
      $('history').classList.remove('hidden');
      loadHistory();
    });
    $('btnHistClose').addEventListener('click', function () { $('history').classList.add('hidden'); });
    $('btnHistSearch').addEventListener('click', loadHistory);
    $('btnHistAll').addEventListener('click', function () { $('h-q').value = ''; $('h-month').value = ''; loadHistory(); });
    $('h-q').addEventListener('keydown', function (e) { if (e.key === 'Enter') loadHistory(); });
    $('histList').addEventListener('click', function (e) {
      var t = e.target;
      if (t.getAttribute('data-load')) loadOne(t.getAttribute('data-load'));
      if (t.getAttribute('data-del')) delOne(t.getAttribute('data-del'));
    });

    /* 새로 작성·잠금·저장·이미지 */
    $('btnNew').addEventListener('click', function () {
      if (!confirm('새 명세서로 시작할까요?\n지금 화면의 내용은 지워집니다(이력에 저장한 것은 남습니다).')) return;
      try { localStorage.removeItem(K_DRAFT); } catch (e) {}
      blank(false);
      recalc();
      toast('새 명세서입니다. 관리사 성명을 적고 [불러오기]를 눌러 주세요.');
    });
    $('btnLock').addEventListener('click', lock);
    /* v3.9: 관리자 화면 전환(복사 이력 | 명세서 작성) · 복사 이력 새로고침 · 로그인 구분 필터 */
    $('admTabLogs').addEventListener('click', function () { setView('logs'); });
    $('admTabEdit').addEventListener('click', function () { setView('edit'); });
    $('admLock').addEventListener('click', lock);
    $('btnLogsRefresh').addEventListener('click', loadCopyLogs);
    $('logChips').addEventListener('click', function (e) {
      var c = e.target.closest ? e.target.closest('.chip') : null;
      if (!c) return;
      LOG_FILTER = c.getAttribute('data-actor') || 'all';
      paintCopyLogs();
    });
    $('btnPng').addEventListener('click', function () { savePng(); });
    $('btnShare').addEventListener('click', function () { startShare(); });
    $('btnCopy').addEventListener('click', copyPng);
    $('btnSave').addEventListener('click', save);
    /* 정식 이미지 미리보기 시트 */
    $('imgShare').addEventListener('click', function () { closeImgSheet(); startShare(); });
    $('imgSave').addEventListener('click', function () {
      closeImgSheet();
      savePng();
    });
    document.addEventListener('click', function (e) {
      var closer = e.target.closest ? e.target.closest('[data-img-close]') : null;
      if (closer) { e.preventDefault(); closeImgSheet(); }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeImgSheet(); });
    /* 카톡 공유(Kakao.Share)도 쓸 수 없을 때만 [PNG 저장]을 주 버튼으로 */
    if (!shareSupported()) $('fab').classList.add('noShare');   // v3.7: v3.6.2 에서 카카오 공유를 빼며 남은 미정의 kakaoInit() 참조 제거(PC·내장에서 boot 오류 방지)
    $('btnLogin').addEventListener('click', doLogin);
    $('pw').addEventListener('keydown', function (e) { if (e.key === 'Enter') doLogin(); });

    /* 오늘앱에서 넘어온 링크 */
    if (hasLinkParams(params)) pendingParams = params;

    /* v3.9: 초안 복원·빈 양식 분기는 로그인 역할을 안 뒤 enter() → initialFill_() 에서 합니다 */
    recalc({ silent: true });

    if (EMBED) { try { document.documentElement.classList.add('embed'); } catch (e0) {} }
    var tok = read(K_SESS), exp = Number(read(K_EXP) || 0);
    if (tok && exp > Date.now()) {
      SESS = tok;
      var sf0 = sessOf_(tok); ROLE = sf0.role; ACTOR = sf0.actor;
      enter(false);
      api('meta').then(function () {}).catch(function () {});
      if (EMBED) embedAsk_();        // v3.7: 부모 권한과 다르면 다시 로그인하도록 요청
    } else if (EMBED) {
      $('gate').classList.remove('hidden');
      embedAsk_();
    } else {
      $('gate').classList.remove('hidden');
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
