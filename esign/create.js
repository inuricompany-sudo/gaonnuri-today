/* ============================================================================
   전자계약 — 작성 화면 (서류 위 직접 입력 · 이름 → 주민번호 선택 → 자동완성)
   2026-12-28 v85 (예찬 님 지시 — 산모 번호 표시): 후보 목록·받는 분 헤더·기간 선택에 `No.292` 처럼 관리현황 B열 No. 표시(ESIGN_API v37 sanmoNos).
   2026-12-28 v78 (예찬 님 지시 — 관리사 계약서 기본값)
   · 관리사 계약서식 기본 계약기간: 오늘부터 10개월(예: 2026-12-28 → 2027-10-28). 날짜 빠른 버튼에 `10개월 뒤` 추가.
   · 관리사 계약서식 기본 지사: `계룡+논산 (한 통 7쪽)` — 예전에는 `논산`(4쪽)이 기본이었습니다.
   · 관리사님 계약서식 선택 시 주민번호·연락처·주소는 `관리사총인원리스트`(전자서명 API workers) 값으로 자동 채움(1쪽 연락처 칸 누락은 fields.js v26에서 수정).
   2026-12-17 v76 (예찬 님 지시 — 산모계약서 계룡·논산 서식 분리)
   · 작성 화면의 `지사` 셀렉터가 `계룡` / `논산` / `세종` 세 가지가 되고(옛 `공통` 없음),
     고른 지사가 서식(sanmo_gyeryong.pdf / sanmo.pdf / sanmo_sejong.pdf)과 칸 자리, `계약목록` C열까지 결정합니다.
   · 산모 자료를 고르면 `관리현황` I열(바우처)·D열(지역)으로 계룡/논산/세종을 자동으로 골라 줍니다.
   2026-12-11 v66 (예찬 님 슬랙 지시 4건 — 시트에 없는 신규 등록 편의 개선)
   · ① 서명일(작성일)도 눌러서 고칩니다 — 고른 날짜는 prefill.wdate 로 문서에 그대로 갑니다.
   · ② 성명·신청인·이용자명은 한 칸만 적어도 나머지가 함께 채워집니다(두 방향 연동).
        그래도 특정 칸만 다르게 적어야 할 때는 [이 칸만 다르게 적기]로 그 칸만 따로 담습니다.
   · ③ 날짜 칸을 누르면 달력(풀캘린더)이 아니라 큰 년·월·일 고르기 + 자주 쓰는 날짜 버튼이 뜹니다.
   · ④ 금액·일수 칸을 누르면 바우처 유형(A-통합-➀형 등)과 기간을 고를 수 있고,
        단가표(총액·정부지원·본인부담)로 나머지 금액이 채워지며, 직접 고치면 바로 다시 계산됩니다.
   2026-12-11 v65 (예찬 님 지시 — 이름 자료 로딩 속도: 탭 세션 5분 캐시로 즉시 열기)
   2026-12-11 v64 (이예찬 님 슬랙 지시 — 로그인만 하면 자료 자동 연결 · 시트 값 그대로)
   2026-12-11 v63 (이예찬 님 슬랙 지시)
   · 보낼 서류(계약서·종료안내문)를 화면에 그대로 띄우고, 그 위 값을 눌러 고칩니다.
   · 이름을 넣으면 산모·관리사 자료(가온누리관리시트·탄야깐 시트)에서 후보를 찾아
     주민번호로 골라 고르면 연락처·주소·기간·바우처유형·금액·관리사·거래번호까지 채웁니다.
   · 채운 값도 눌러서 직접 고칠 수 있고, 금액·일수는 고치는 즉시 다시 계산됩니다.
   app.js 뒤에 읽히며 renderCreate 를 이 화면으로 바꿉니다.
   ========================================================================== */
(function () {
  var PPL_API = 'https://script.google.com/macros/s/AKfycbyVHLMXeJ-z-c5fhfcZAVY3Wlk1SJlMGp13JeLKFtLr1G-UyI-zV02k8zx-xiRcPVWmRQ/exec';
  var SESS_KEY = 'es_ppl_sess_v1';

  var CF = null;          // 작성 중인 값
  var DOC = { pages: [], fields: [], form: '', els: {} };
  var PPL = null;         // people 자료(산모·관리사·가격표)
  var PPL_ST = '';        // '' | 'load' | 'ok' | 'need' | 'err'
  var PPL_JOB = null;     // 진행 중인 요청(한 번만)
  var SUG = [];
  var SUG_TOTAL = 0;
  var SUG_HOLD = false;

  /* ------------------------------ 작은 도우미 ------------------------------ */
  function q(s) { return document.querySelector(s); }
  function ls(k, v) {
    try {
      if (v === undefined) return window.localStorage.getItem(k);
      if (v === null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v);
    } catch (e) { }
    return null;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function digits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
  function money(v) {
    var n = Number(digits(v));
    if (!String(v == null ? '' : v).trim() || !isFinite(n)) return '';
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function birthOfJumin(j) {
    var d = digits(j);
    if (d.length < 7) return '';
    var g = Number(d.charAt(6)), y = ((g === 3 || g === 4 || g === 7 || g === 8) ? 2000 : 1900) + Number(d.slice(0, 2));
    return y + '-' + d.slice(2, 4) + '-' + d.slice(4, 6);
  }
  function daysBetween(a, b) {
    var m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(a || ''), m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b || '');
    if (!m1 || !m2) return 0;
    var d1 = new Date(+m1[1], +m1[2] - 1, +m1[3]), d2 = new Date(+m2[1], +m2[2] - 1, +m2[3]);
    var n = Math.round((d2 - d1) / 86400000) + 1;
    return n > 0 ? n : 0;
  }
  /* 계약기간 더하기(v78) — 달력 월 기준(같은 날), 그 달에 없는 날이면 그 달 마지막 날로 맞춥니다.
     예: 2026-12-28 + 10개월 → 2027-10-28 */
  function addMonths(s, n) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return '';
    var y = +m[1], mo = (+m[2] - 1) + (Number(n) || 0), d = +m[3];
    y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12;
    var last = new Date(y, mo + 1, 0).getDate();
    if (d > last) d = last;
    return y + '-' + pad(mo + 1) + '-' + pad(d);
  }
  function ymdParts(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? { y: m[1], m: m[2], d: m[3] } : { y: '', m: '', d: '' };
  }

  /* ------------------------------ 자료 불러오기 ------------------------------
     v64: 전자서명 앱에 관리자로 로그인하면 그 로그인 토큰(window.SID)만으로 자료가 연결됩니다.
          (따로 [연결] 버튼을 누르거나 비밀번호를 다시 넣지 않습니다. 새로고침·재진입도 그대로)
          급여명세서 관리자 세션(30일)이 있으면 그것을 먼저 쓰고, 없거나 만료되면 토큰으로 갑니다.
     -------------------------------------------------------------------------- */
  function esignTok() { return String(window.SID || ''); }
  /* v65: 한 번 받은 이름 자료를 탭 세션에 5분 동안 두고 씁니다.
     새 문서를 열거나 화면을 다시 그릴 때 서버를 기다리지 않고 바로 이름 검색이 됩니다.
     (5분이 지나면 다시 받아 옵니다 — 서버도 5분 캐시라 대개 1초 안에 옵니다) */
  var PPL_LS = 'es_ppl_cache_v1', PPL_TTL = 5 * 60 * 1000;
  function pplReadCache() {
    try {
      var o = JSON.parse(window.sessionStorage.getItem(PPL_LS) || 'null');
      if (o && o.d && o.d.mothers && o.t && (Date.now() - o.t) < PPL_TTL) return o.d;
    } catch (e) { }
    return null;
  }
  function pplWriteCache(d) {
    try { window.sessionStorage.setItem(PPL_LS, JSON.stringify({ t: Date.now(), d: d })); } catch (e) { }
  }
  /* v78(2026-12-28): 관리사 주소·연락처·주민번호는 메인 시트 `관리사총인원리스트`가 기준.
     people API(급여명세서 API v2)의 workers 는 옛 협업 파일 `관리사목록`에서 오므로,
     전자서명 API의 읽기 전용 workers 액션(관리사총인원리스트 6행~ C 성명·F 전화·G 주민번호·H 주소)으로 덮어씁니다.
     실패하면 people 값 그대로 씁니다. */
  function workersSheet_() {
    if (!window.api || !window.SID) return Promise.resolve(null);
    return window.api({ action: 'workers', sid: window.SID }).then(function (r) {
      return (r && r.ok && r.workers && r.workers.length) ? r.workers : null;
    }).catch(function () { return null; });
  }
  /* v85(2026-12-28): 산모 번호 — 메인 `관리현황` B열 No(ESIGN_API v37 sanmoNos). 실패하면 null → periods[].no 로 폴백 */
  function sanmoNosSheet_() {
    if (!window.api || !window.SID) return Promise.resolve(null);
    return window.api({ action: 'sanmoNos', sid: window.SID }).then(function (r) {
      return (r && r.ok && r.list && r.list.length) ? r.list : null;
    }).catch(function () { return null; });
  }
  function pplGet(force) {
    if (!force && !PPL) {
      var c0 = pplReadCache();
      if (c0) { PPL = c0; PPL_ST = 'ok'; return Promise.resolve(c0); }
    }
    if (PPL_JOB && !force) return PPL_JOB;
    var sess = ls(SESS_KEY) || '', tok = esignTok();
    if (!sess && !tok) { PPL_ST = 'need'; return Promise.resolve(null); }
    PPL_ST = 'load';
    var body = { action: 'people', session: sess, esign: tok };
    if (force) body.refresh = true;
    var wJob = workersSheet_();          // v78: 관리사총인원리스트 — people 과 동시에 받아
    var nJob = sanmoNosSheet_();         // v85: 관리현황 B열 산모 No 목록
    PPL_JOB = fetch(PPL_API, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.ok) {
        return Promise.all([wJob, nJob]).then(function (pair) {
          var ws = pair[0], ns = pair[1];
          if (ws) d.workers = ws;        // v78: 있으면 people 의 workers(관리사목록)를 덮어씁니다
          if (ns) d.sanmoNos = ns;       // v85: 관리현황 B열 산모 No 목록
          PPL = d; PPL_ST = 'ok'; pplWriteCache(d); return d;
        });
      }
      if (d && (d.error === 'need_login' || d.error === 'bad_session')) { ls(SESS_KEY, null); try { window.sessionStorage.removeItem(PPL_LS); } catch (e0) { } }
      PPL_ST = 'need';
      return null;
    }).catch(function () { PPL_ST = 'err'; return null; })
      .then(function (r) { PPL_JOB = null; return r; });
    return PPL_JOB;
  }
  /* 로그인 직후 미리 불러 둡니다 — 새 문서를 열면 바로 이름 검색이 됩니다 */
  function pplWarm() { if (!PPL) pplGet(); }
  function pplLogin(pw) {
    return fetch(PPL_API, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'login', password: pw })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok) return { ok: false, error: (d && d.error) || 'fail' };
      if (d.role !== 'admin') return { ok: false, error: 'not_admin' };
      ls(SESS_KEY, d.session);
      return pplGet().then(function () { return { ok: true }; });
    }).catch(function () { return { ok: false, error: 'net' }; });
  }

  /* 계약목록(이미 만든 문서)도 사람 후보로 씁니다 — 금액·관리사가 이미 들어 있어요 */
  function pplFromDocs() {
    var list = (window._lastList || []), out = [], seen = {};
    list.forEach(function (c) {
      if (!c || !c.name) return;
      var k = c.name + '|' + digits(c.jumin || c.birth) + '|' + (c.start || '');
      if (seen[k]) return;
      seen[k] = 1;
      out.push({
        n: c.name, j: c.jumin || '', b: c.birth || '', ph: c.phone || '', ad: c.address || '',
        start: c.start || '', end: c.end || '', token: c.token, st: '계약 ' + (c.status || ''),
        from: '계약', type: c.type || '', no: c.no || ''
      });
    });
    return out;
  }

  function allPeople() {
    var out = [];
    var seen = {};
    function key(p) { return p.n + '|' + digits(p.j || p.b); }
    ((PPL && PPL.mothers) || []).forEach(function (m) {
      if (!m || !m.n) return;
      var k = key(m);
      if (seen[k]) return;
      seen[k] = 1;
      out.push(m);
    });
    pplFromDocs().forEach(function (d) {
      var k = key(d);
      if (seen[k]) return;
      /* 같은 이름이면서 주민번호·생년월일이 같거나, 계약 쪽에 인적사항이 없으면 건너뜁니다 */
      var dup = out.some(function (o) {
        if (o.n !== d.n) return false;
        if (digits(o.j) && digits(d.j)) return digits(o.j) === digits(d.j);
        if (o.b && d.b) return o.b === d.b;
        return !d.j && !d.b;
      });
      if (dup) return;
      seen[k] = 1;
      out.push(d);
    });
    return out;
  }
  function workersAll() { return (PPL && PPL.workers) || []; }

  /* v85: 산모 번호(No.) — ESIGN_API sanmoNos(관리현황 B열)에서 이름·기간으로 맞춰 고르고,
     없으면 사람 자료의 period.no → 계약목록 no 순서로 씁니다. 관리사 계약서에는 쓰지 않습니다. */
  function noOfPerson(p) {
    if (!p) return '';
    var list = (PPL && PPL.sanmoNos) || [];
    if (list.length) {
      var nm = String(p.n || '').trim();
      var best = null, bestSc = -1;
      for (var i = 0; i < list.length; i++) {
        var x = list[i];
        if (String(x.n || '').trim() !== nm) continue;
        var sc = x.st === '진행중' ? 10 : (x.st === '대기' ? 5 : (x.st === '완료' ? 1 : 0));
        if (p.start && x.start && x.start === p.start) sc += 40;
        if (p.end && x.end && x.end === p.end) sc += 40;
        if (sc >= bestSc) { bestSc = sc; best = x; }
      }
      if (best) return String(best.no || '');
    }
    var ps = p.periods || [];
    for (var j = 0; j < ps.length; j++) { if (ps[j] && ps[j].no) return String(ps[j].no); }
    return String(p.no || '');
  }

  /* '곽서영(카드)' · '강현영지정(지정비X)' · '김용미(계룡)' 같은 표기에서 이름만 남겨 찾습니다 */
  function normWorkerName(v) {
    return String(v == null ? '' : v)
      .replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ')
      .replace(/관리사님|관리사|님|지정|요청|대타|희망|가능|배정/g, '')
      .replace(/[0-9]+/g, '').replace(/\s+/g, '').trim();
  }
  function workerInfo(name) {
    var n = normWorkerName(name);
    if (!n) return null;
    var ws = workersAll();
    for (var i = 0; i < ws.length; i++) if (normWorkerName(ws[i].n) === n) return ws[i];
    for (var j = 0; j < ws.length; j++) {
      var wn = normWorkerName(ws[j].n);
      if (wn && (wn.indexOf(n) === 0 || n.indexOf(wn) === 0)) return ws[j];
    }
    return null;
  }
  /* 제공인력 목록 — 서버가 관리사목록과 대조해 정리한 wn(이름)·wp(연락처)를 우선 씁니다.
     C형(쌍둥이)은 담당 2명, 그 밖에는 1명(양식 작성규칙) */
  function pickWorkers(p, form) {
    var names = (p && p.wn && p.wn.length) ? p.wn.slice(0) : [p && p.w1, p && p.w2].filter(Boolean);
    var out = [], seen = {};
    names.forEach(function (n, i) {
      var k = normWorkerName(n);
      if (!k || seen[k]) return;
      seen[k] = 1;
      var ph = (p.wp && p.wp[i]) || '';
      if (!ph) {                       /* 서버가 못 준 경우에만 — 같은 이름이 한 명일 때만 번호를 씁니다 */
        var w = workerInfo(n);
        if (w && normWorkerName(w.n) === k) ph = w.ph || '';
      }
      out.push({ n: n, ph: ph });
    });
    var max = (form === 'sanmo' && /^C/.test(String(p.voucher || '').replace(/\s+/g, ''))) ? 2 : 1;
    return out.slice(0, max);
  }

  /* 바우처 유형 + 일수 → 서비스가격·정부지원·본인부담 (가온누리관리시트 > 2026바우처가격) */
  function priceFor(voucher, days) {
    var types = (PPL && PPL.types) || [];
    if (!types.length) return null;
    var v = String(voucher || '').replace(/\s+/g, ' ').trim();
    if (!v) return null;
    var hit = null;
    var nv = normCode(v);          /* v66: '➀'와 '1'을 같은 것으로 봅니다 (시트 표기 흔들림 대응) */
    for (var i = 0; i < types.length; i++) {
      var nc = normCode(types[i].code);
      if (nc && nv.indexOf(nc) >= 0) { hit = types[i]; break; }
    }
    if (!hit) return null;
    var k = -1;
    if (/단축/.test(v)) k = 0;
    else if (/연장/.test(v)) k = 2;
    else if (/표준/.test(v)) k = 1;
    if (k < 0) {
      var d = Number(digits(days));
      if (d && hit.days) {
        for (var j = 0; j < hit.days.length; j++) if (Number(hit.days[j]) === d) k = j;
      }
      if (k < 0) k = 1;
    }
    var total = (hit.price && hit.price[k]) || ((hit.gov[k] || 0) + (hit.self[k] || 0));
    return { total: total, gov: hit.gov[k] || 0, self: hit.self[k] || 0, days: (hit.days || [])[k] || '', code: hit.code };
  }

  /* 공휴일 목록(탄야깐 산모관리 > 공휴일) — 자료 응답에 함께 옵니다 */
  function holidaySet() {
    var m = {};
    ((PPL && PPL.holidays) || []).forEach(function (d) { m[d] = 1; });
    return m;
  }
  /* 시작일 포함, 주말·공휴일을 뺀 실제 서비스 일수 (양식 작성규칙) */
  function workDays(a, b) {
    var m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(a || ''), m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b || '');
    if (!m1 || !m2) return 0;
    var d = new Date(+m1[1], +m1[2] - 1, +m1[3]), e = new Date(+m2[1], +m2[2] - 1, +m2[3]);
    var hol = holidaySet(), n = 0, guard = 0;
    while (d <= e && guard++ < 800) {
      var w = d.getDay(), s = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      if (w !== 0 && w !== 6 && !hol[s]) n++;
      d.setDate(d.getDate() + 1);
    }
    return n;
  }

  /* ------------------------------ 문서 정의 ------------------------------ */
  function cfForm(type) {
    if (type === '서비스 종료안내문') return 'close';
    if (type === '산모계약서') return 'sanmo';
    if (type.indexOf('세종') >= 0) return 'sejong';
    if (type.indexOf('tpl:') === 0) return 'custom';
    return 'contract';
  }
  /* v76: 산모계약서 지사 — `계룡` / `논산` / `세종` (계룡만 서식과 칸 자리가 다름) */
  function sanmoBranch() {
    var b = String(CF && CF.branch || '');
    if (b === '세종' || b === '계룡' || b === '논산') return b;
    return '논산';            // 옛 `공통`·미지정 — 지금까지 쓰던 논산 서식
  }
  function sanmoPdfName(b) {
    if (window.sanmoPdfOf) return window.sanmoPdfOf(b);     // app.js 의 상수와 같은 이름(?v= 포함)
    b = String(b || '');
    if (b === '세종') return 'sanmo_sejong.pdf?v=4';   // v80: 봄다움 기준 재작성(v79 연도 20 제거 포함)
    if (b === '계룡') return 'sanmo_gyeryong.pdf?v=1';
    return 'sanmo.pdf?v=2';
  }
  /* 시트/캘린더 값으로 지사 정하기 — `관리현황` I열(바우처) 또는 D열(지역)
     · 계룡 → 계룡 / 논산·부여 등 논산 관할 → 논산 / 세종 → 세종, 못 찾으면 '' (지금 값 그대로) */
  function jisaFromRec(p, rec) {
    var s = [
      (rec && rec.voucher) || '', (p && p.voucher) || '',
      (rec && rec.region) || '', (p && p.rg) || '',
      (rec && rec.rg) || ''
    ].join(' ');
    if (/세종/.test(s)) return '세종';
    if (/계룡/.test(s)) return '계룡';
    if (/논산|부여/.test(s)) return '논산';
    return '';
  }
  function cfBranch(type) {
    if (type === '산모계약서') return sanmoBranch();
    if (type.indexOf('세종') >= 0) return '세종';
    if (type === '서비스 종료안내문') return '';
    return (CF.branch === '계룡' || CF.branch === '논산') ? CF.branch : '계룡+논산';
  }
  function fieldsOf(form, branch) {
    if (form === 'close') return window.CLOSE_FIELDS;
    if (form === 'sanmo') return window.sanmoFieldsFor ? window.sanmoFieldsFor(branch) : window.SANMO_FIELDS;
    if (form === 'sejong') return window.SEJONG_FIELDS;
    return window.CONTRACT_FIELDS;
  }
  function pagesOf(form, branch) {
    if (form === 'close') return window.CLOSE_PAGES.slice(0);
    if (form === 'sanmo') return window.SANMO_PAGES.slice(0);
    if (form === 'sejong') return window.SEJONG_PAGES.slice(0);
    return window.branchPages ? window.branchPages(branch) : [1, 2, 3, 4, 5, 6, 7];
  }
  function docPdfFor(form) {
    if (form === 'close') return window.CLOSE_PDF || 'close.pdf';
    if (form === 'sanmo') {
      var nb = sanmoBranch(), nm = sanmoPdfName(nb);
      var cfg = nb === '세종' ? window.SANMO_SEJONG_PDF : (nb === '계룡' ? window.SANMO_GYERYONG_PDF : window.SANMO_PDF);
      return cfg || nm;
    }
    if (form === 'sejong') return window.SEJONG_PDF || 'sejong.pdf';
    return window.CONTRACT_PDF || 'contract.pdf';
  }
  function pdfFileOf(form) {
    if (form === 'close') return 'close.pdf';
    if (form === 'sanmo') return sanmoPdfName(sanmoBranch());
    if (form === 'sejong') return 'sejong.pdf';
    return 'contract.pdf';
  }

  /* 문서 종류가 바뀌면 app.js 의 PDF 캐시를 버립니다 */
  function setDocPdf(form) {
    window.CONTRACT_PDF = 'contract.pdf';
    window.CLOSE_PDF = 'close.pdf';
    window.SANMO_PDF = 'sanmo.pdf?v=2';
    window.SANMO_GYERYONG_PDF = 'sanmo_gyeryong.pdf?v=1';
    window.SEJONG_PDF = 'sejong.pdf';
    window.SANMO_SEJONG_PDF = 'sanmo_sejong.pdf?v=4';   // v80: 봄다움 기준 재작성(v79 연도 20 제거 포함)
    /* app.js 의 docPdf() 는 FORM 전역을 봅니다 — 작성 화면에서는 form 을 맞춰 둡니다 */
    window.FORM = form;
    /* v76: 작성 화면에는 아직 CT(수신자 문서)가 없어 지사를 알 수 없습니다 → 고른 지사의 서식을 직접 넘깁니다 */
    window.SANMO_BRANCH_PDF = form === 'sanmo' ? sanmoPdfName(sanmoBranch()) : '';
    if (window.syncDocPdf) window.syncDocPdf(); else if (window.resetDocCache) window.resetDocCache();
    return pdfFileOf(form);
  }
  function pageImg(pno) {
    /* app.js pageImage 는 docPdf() 를 쓰므로, FORM 을 맞춘 뒤 호출합니다 */
    return window.pageImage(pno);
  }

  /* ------------------------------ 값(슬롯) ------------------------------ */
  /* 필드의 src 로 "어디에 저장할지"를 정합니다. 앱의 valOf() 그대로 읽히도록
     CT 모양(name·birth·jumin·phone·address·start·end·prefill)에 담습니다. */
  function slotOf(f) {
    var s = String(f.src || '');
    if (s.indexOf('p:') === 0) return { pf: s.slice(2) };
    if (s.indexOf('calc:') === 0) return { calc: s.slice(5) };
    if (s === 'name' || s === 'birth' || s === 'jumin' || s === 'phone' || s === 'address') return { k: s };
    if (s === 'startY' || s === 'startM' || s === 'startD') return { k: 'start', part: s.slice(5).toLowerCase() };
    if (s === 'endY' || s === 'endM' || s === 'endD') return { k: 'end', part: s.slice(3).toLowerCase() };
    if (s === 'yyyy' || s === 'yy' || s === 'mm' || s === 'dd') return { today: s };
    return { pf: f.id };
  }
  function valOf(f) { return window.valOf(f, CF.data); }
  function setSlot(f, v) {
    var s = slotOf(f);
    var d = CF.data;
    if (s.calc) return;
    if (s.pf) { d.prefill[s.pf] = v; return; }
    if (s.today) { d.today = d.today || {}; d.today[s.today] = v; return; }
    if (s.part) {
      /* 년/월/일 한 칸만 고칩니다 — 자리수가 다 차면 그때 반영합니다 */
      var cur = ymdParts(d[s.k]);
      var need = (s.part === 'y') ? 4 : 2;
      if (digits(v).length !== need) return;
      cur[s.part] = digits(v);
      if (cur.y && cur.m && cur.d) d[s.k] = cur.y + '-' + cur.m + '-' + cur.d;
      return;
    }
    d[s.k] = v;
  }
  function isCalc(f) { return String(f.src || '').indexOf('calc:') === 0; }
  function isAuto(f) { return CF.filled.indexOf(f.src || f.id) >= 0; }

  /* 값 표시(라벨) */
  var LB = {
    name: '성명', birth: '생년월일', jumin: '주민등록번호', phone: '연락처', address: '주소',
    'p:user': '이용자(산모)', 'p:worker': '제공인력(관리사)', 'p:workerPhone': '관리사 연락처',
    'p:worker2': '제공인력(2)', 'p:workerPhone2': '제공인력(2) 연락처',
    'p:voucher': '이용유형(바우처)', 'p:term': '서비스기간', 'p:days': '서비스 일수',
    'p:total': '총 금액(표준서비스)', 'p:gov': '정부지원금', 'p:self': '본인부담금',
    'p:add': '추가(부가)서비스 금액', 'p:addMemo': '부가서비스 내용', 'p:txn': '영수증 거래번호',
    'p:beforePeriod': '기존 제공기간', 'p:afterPeriod': '변경 제공기간',
    'p:beforeWorker': '기존 제공인력', 'p:afterWorker': '변경 제공인력',
    'p:endY': '서비스 종료일(년)', 'p:endM': '서비스 종료일(월)', 'p:endD': '서비스 종료일(일)',
    'p:applyY': '변경 적용일(년)', 'p:applyM': '변경 적용일(월)', 'p:applyD': '변경 적용일(일)',
    yyyy: '작성일(년)', yy: '작성일(연도 2자리)', mm: '작성일(월)', dd: '작성일(일)',
    startY: '시작일(년)', startM: '시작일(월)', startD: '시작일(일)',
    endY: '종료일(년)', endM: '종료일(월)', endD: '종료일(일)'
  };
  function labelOf(f) {
    if (LB[f.src]) return LB[f.src];
    if (LB[f.id]) return LB[f.id];
    if (f.id && LB[f.id.replace(/^[a-z]+_?/, '')]) return LB[f.id.replace(/^[a-z]+_?/, '')];
    return '값';
  }
  var CALC_LB = {
    refund: '1일 환급 금액', tot_sum: '합계(표준+부가)', tot_std: '표준서비스', tot_add: '부가서비스',
    gov_sum: '정부지원(합계)', gov_std: '정부지원(표준)', self_sum: '본인부담(합계)',
    self_std: '본인부담(표준)', self_add: '본인부담(부가)', addmemo: '부가서비스 내용',
    price_std: '총 가격(기준)', price_auto: '총 가격(자율)', selfp_std: '본인부담(기준)', selfp_auto: '본인부담(자율)'
  };

  window.EsignPpl = { warm: pplWarm, login: pplLogin, data: function () { return PPL; }, state: function () { return PPL_ST; } };

  /* ===================== v66: 날짜 칸 · 이름 연동 · 금액 유형 =====================
     예찬 님 지시(2026-12-11) — 시트에 없는 신규 등록을 편하게
     ① 날짜 칸: 풀캘린더 대신 큰 년·월·일 고르기 + 자주 쓰는 날짜 (서명일도 수정 가능)
     ② 이름 칸: 성명·신청인·이용자명 중 하나만 적으면 나머지가 함께 채워짐
     ③ 금액 칸: 바우처 유형·기간을 고르면 단가표로 총액·정부지원·본인부담·일수가 채워짐
     ============================================================================ */
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var PERIOD_LB = ['단축', '표준', '연장'];          // 단가표 days[0·1·2] = 단축·표준·연장

  function ymdJoin(y, m, dd) {
    var Y = digits(y), M = digits(m), D = digits(dd);
    if (Y.length !== 4 || !M || !D) return '';
    return Y + '-' + pad(Number(M)) + '-' + pad(Number(D));
  }
  function dateOk(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  /* 이 칸이 어느 날짜를 고치는 칸인지 — 아니면 null */
  function dateTargetOf(f) {
    var s = String(f.src || '');
    if (s === 'p:endY' || s === 'p:endM' || s === 'p:endD') return { k: 'p:end', label: '서비스 종료일' };
    if (s === 'p:applyY' || s === 'p:applyM' || s === 'p:applyD') return { k: 'p:apply', label: '변경 적용일' };
    if (/^start[YMD]$/.test(s)) return { k: 'start', label: '시작일' };
    if (/^end[YMD]$/.test(s)) return { k: 'end', label: '종료일' };
    if (s === 'yyyy' || s === 'yy' || s === 'mm' || s === 'dd') return { k: 'wdate', label: '작성일(서명일)' };
    return null;
  }
  function dateValOf(k) {
    var d = CF.data, pf = d.prefill || {};
    if (k === 'start') return dateOk(d.start) ? d.start : '';
    if (k === 'end') return dateOk(d.end) ? d.end : '';
    if (k === 'wdate') return dateOk(d.wdate) ? d.wdate : todayStr();
    if (k === 'p:end') return ymdJoin(pf.endY, pf.endM, pf.endD) || (dateOk(d.end) ? d.end : '');
    if (k === 'p:apply') return ymdJoin(pf.applyY, pf.applyM, pf.applyD) || (dateOk(d.start) ? d.start : '');
    return '';
  }
  function putDate(k, iso) {
    var d = CF.data, pf = d.prefill || {}, p = ymdParts(iso);
    if (!p.y || !p.m || !p.d) return;
    if (k === 'start') {
      d.start = iso;
      /* 거래번호는 시작일로 만들어지므로, 손대지 않은 자동 거래번호는 시작일에 맞춰 다시 만듭니다 */
      if (cfForm(CF.type) === 'sanmo' && pf.txn && window.txnAuto && !CF.txnManual) pf.txn = window.txnAuto(iso);
    } else if (k === 'end') {
      d.end = iso;
    } else if (k === 'wdate') {
      d.wdate = iso; pf.wdate = iso;
    } else if (k === 'p:end') {
      pf.endY = p.y; pf.endM = p.m; pf.endD = p.d; pf.endDate = iso;
      if (cfForm(CF.type) === 'close') d.end = iso;
      markFilled(['p:endY', 'p:endM', 'p:endD']);
    } else if (k === 'p:apply') {
      pf.applyY = p.y; pf.applyM = p.m; pf.applyD = p.d;
      markFilled(['p:applyY', 'p:applyM', 'p:applyD']);
    }
    recalc();
    refreshValues();
  }

  /* 이름이 같은 사람이 들어가는 칸 — 성명(name)과 이용자(산모)(p:user) */
  function isNameSrc(f) { var s = String((f && f.src) || ''); return s === 'name' || s === 'p:user'; }
  function nameFields() {
    return (DOC.fields || []).filter(function (f) { return f.t === 'text' && isNameSrc(f); });
  }

  /* '➀' 같은 원문자와 숫자 1을 같은 것으로 봅니다 (시트 표기 A-통합-1형 ↔ 단가표 A-통합-➀형) */
  function normCode(v) {
    return String(v == null ? '' : v)
      .replace(/[\u2460-\u2473]/g, function (c) { return String(c.charCodeAt(0) - 0x245F); })
      .replace(/[\u3251-\u325F]/g, function (c) { return String(c.charCodeAt(0) - 0x3250); })
      .replace(/\s+/g, '').toUpperCase();
  }
  function typeByCode(code) {
    var ts = (PPL && PPL.types) || [], n = normCode(code);
    if (!n) return null;
    for (var i = 0; i < ts.length; i++) if (normCode(ts[i].code) === n) return ts[i];
    for (var j = 0; j < ts.length; j++) { var cj = normCode(ts[j].code); if (cj && (cj.indexOf(n) === 0 || n.indexOf(cj) === 0)) return ts[j]; }
    return null;
  }
  function typePeriodIdx(voucher) {
    var v = String(voucher || '');
    if (/단축/.test(v)) return 0;
    if (/연장/.test(v)) return 2;
    if (/표준/.test(v)) return 1;
    return -1;
  }
  /* 금액·일수·유형 칸인지 */
  function moneyTargetOf(f) {
    var s = slotOf(f);
    if (s.pf === 'voucher') return 'voucher';
    if (/^(total|gov|self)$/.test(s.pf || '')) return 'amt';
    if (s.pf === 'days') return 'days';
    return '';
  }

  /* ------------------------------ 화면 ------------------------------ */
  function newCF(type) {
    return {
      type: type || '산모계약서',
      branch: '계룡+논산',     /* v78: 관리사 계약서식 기본은 계룡+논산 한 통(7쪽). 산모계약서는 sanmoBranch()가 지정 없으면 논산으로 봅니다 */
      tplId: '',
      person: null,
      filled: [],                 // 자동으로 채운 src
      data: {
        name: '', birth: '', jumin: '', phone: '', address: '', start: '', end: '',
        wdate: todayStr(),        // v66: 문서 작성일(서명일) — 눌러서 고치면 이것이 문서에 찍힙니다
        today: {}, prefill: {}
      }
    };
  }

  function renderCreate() {
    var appEl = window.app;
    appEl.innerHTML = '';
    if (!CF) CF = newCF('산모계약서');
    var wrap = document.createElement('div');
    wrap.className = 'cf-wrap';
    wrap.innerHTML =
      '<div class="cf-top">' +
        '<div class="cf-top1">' +
          '<button class="cf-back" id="cf_back" title="목록으로">‹</button>' +
          '<div class="t">새 문서</div>' +
          '<select class="cf-type" id="cf_type">' +
            '<option>산모계약서</option>' +
            '<option>관리사님 계약서식</option>' +
            '<option>관리사님 계약서식 (세종봄다움)</option>' +
            '<option>서비스 종료안내문</option>' +
            '<optgroup label="내가 만든 양식" id="cf_tpls"></optgroup>' +
          '</select>' +
        '</div>' +
        '<div class="cf-find">' +
          '<span class="mag">🔍</span>' +
          '<input id="cf_q" type="text" inputmode="search" autocomplete="off" placeholder="이름을 넣으면 주민번호로 골라 채웁니다">' +
          '<button class="clr" id="cf_qx" title="지우기">✕</button>' +
          '<div class="cf-sug" id="cf_sug" style="display:none"></div>' +
        '</div>' +
        '<div class="cf-who empty" id="cf_who"><div><div class="big">받는 분을 골라 주세요</div><div class="sub">이름을 넣고 후보에서 주민번호로 고르면 나머지를 채웁니다</div></div></div>' +
      '</div>' +
      '<div class="cf-doc" id="cf_doc"><div class="cf-hint">서류를 불러오는 중입니다…</div></div>' +
      '<div style="margin:6px 12px 14px;background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:10px 11px">' +
        '<div style="font-size:12px;color:#6b7280;margin-bottom:6px">회신받을 이메일 (선택) — 서명이 끝나면 완성된 PDF를 이 메일로도 보냅니다</div>' +
        '<input id="cf_mail" type="email" inputmode="email" autocomplete="off" placeholder="name@example.com" style="width:100%;box-sizing:border-box;border:1px solid #d1d5db;border-radius:10px;padding:10px;font-size:16px">' +
      '</div>' +
      '<div class="cf-bot">' +
        '<button class="btn ghost" id="cf_pv">미리보기</button>' +
        '<button class="btn" id="cf_make">링크 만들기</button>' +
      '</div>' +
      '<div id="c_result" style="margin:14px 12px 30px"></div>';
    appEl.appendChild(wrap);

    q('#cf_back').onclick = function () { window.SANMO_BRANCH_PDF = ''; window.refreshList && window.refreshList(); };
    q('#cf_type').value = CF.type;
    function setFindHint() {
      var qi0 = q('#cf_q');
      if (!qi0) return;
      qi0.setAttribute('placeholder', /관리사/.test(String(CF.type || ''))
        ? '관리사 이름을 넣으면 주민번호·연락처로 골라 채웁니다'
        : '이름을 넣으면 주민번호로 골라 채웁니다');
    }
    setFindHint();
    q('#cf_type').onchange = function () {
      var wasWorker = /관리사/.test(CF.type), nowWorker = /관리사/.test(this.value);
      CF.type = this.value;
      setFindHint();
      CF.tplId = this.value.indexOf('tpl:') === 0 ? this.value.slice(4) : '';
      if (wasWorker !== nowWorker) {           /* 산모 ↔ 관리사 서류는 받는 분이 달라 새로 시작합니다 */
        var keepType = CF.type;
        CF = newCF(keepType);
        CF.type = keepType;
        var qi2 = q('#cf_q'); if (qi2) qi2.value = '';
        showSug('');                       /* v64.6: 종류를 바꾸면 지난 후보 목록(산모↔관리사)을 지웁니다 */
      } else if (CF.person) {
        pick(CF.person);
        return;
      }
      DOC = { pages: [], fields: [], form: '', els: {} };
      renderDoc();
      renderWho();
    };
    var ti = setTimeout(function () { }, 0); clearTimeout(ti);

    /* 이름 찾기 */
    var qi = q('#cf_q');
    qi.addEventListener('input', function () { showSug(this.value); });
    qi.addEventListener('focus', function () { if (SUG_HOLD) return; if (this.value.trim()) showSug(this.value); });
    q('#cf_qx').onclick = function () { qi.value = ''; showSug(''); qi.focus(); };

    q('#cf_pv').onclick = preview;
    q('#cf_make').onclick = create;

    /* 내가 만든 양식 */
    if (window.CustomDoc && CustomDoc.listTemplates) {
      CustomDoc.listTemplates().then(function (r) {
        var g = q('#cf_tpls');
        if (!g || !r || !r.ok) return;
        (r.list || []).forEach(function (t) {
          var o = document.createElement('option');
          o.value = 'tpl:' + t.id; o.textContent = t.name;
          g.appendChild(o);
        });
        if (!(r.list || []).length) g.label = '내가 만든 양식 (없음)';
      }).catch(function () { });
    }

    renderDoc();
    renderWho();
    if (!PPL) pplGet().then(function () {
      if (!q('#cf_q')) return;
      renderStatus();
      var cur = q('#cf_q');
      if (cur && cur.value.trim() && !CF.person) showSug(cur.value);      /* 자료가 늦게 와도 지금 친 이름으로 다시 찾습니다 */
    });
  }

  function renderStatus() {
    var who = q('#cf_who');
    if (!who || CF.person) return;
    if (PPL_ST === 'need') {
      who.className = 'cf-who empty';
      who.innerHTML = '<div><div class="big">자료 연결이 필요합니다</div>' +
        '<div class="sub">이름 → 주민번호 선택 → 자동완성을 쓰려면 한 번만 연결해 주세요</div></div>' +
        '<button class="x" id="cf_conn">연결</button>';
      q('#cf_conn').onclick = openConnect;
    } else if (PPL_ST === 'err') {
      who.className = 'cf-who empty';
      who.innerHTML = '<div><div class="big">자료를 불러오지 못했습니다</div><div class="sub">이름을 직접 넣고 서류 위에서 고칠 수 있습니다</div></div>';
    }
  }

  function openConnect() {
    var sh = sheet(
      '<h3>자료 연결</h3>' +
      '<div class="sub">산모·관리사 인적사항과 바우처 금액을 불러오려면 급여명세서 관리자 비밀번호가 필요합니다.<br>한 번 연결하면 30일 동안 다시 묻지 않습니다.</div>' +
      '<input type="password" id="cf_pw" placeholder="관리자 비밀번호" autocomplete="off">' +
      '<div class="row2"><button class="btn ghost" id="cf_no">취소</button><button class="btn" id="cf_yes">연결</button></div>');
    setTimeout(function () { try { sh.querySelector('#cf_pw').focus(); } catch (e) { } }, 80);
    sh.querySelector('#cf_no').onclick = function () { sh.remove(); };
    sh.querySelector('#cf_yes').onclick = function () {
      var pw = sh.querySelector('#cf_pw').value;
      if (!pw) return;
      this.disabled = true; this.textContent = '연결 중…';
      pplLogin(pw).then(function (r) {
        sh.remove();
        if (!r.ok) {
          if (window.toast) toast(r.error === 'not_admin' ? '관리자 비밀번호가 아닙니다' : (r.error === 'bad_password' ? '비밀번호가 맞지 않습니다' : '연결하지 못했습니다'));
          return;
        }
        if (window.toast) toast('자료를 연결했습니다');
        renderWho();
      });
    };
  }

  /* 받는 분 표시 */
  function renderWho() {
    var who = q('#cf_who');
    if (!who) return;
    if (!CF.person) {
      who.className = 'cf-who empty';
      if (PPL_ST === 'need') { renderStatus(); return; }
      var wk = /관리사/.test(String(CF.type || ''));
      who.innerHTML = '<div><div class="big">' + (wk ? '관리사를 골라 주세요' : '받는 분을 골라 주세요') + '</div><div class="sub">' +
        (wk ? '관리사 이름을 넣고 후보에서 고르면 주민번호·연락처·주소가 채워집니다' : '이름을 넣고 후보에서 주민번호로 고르면 나머지를 채웁니다') + '</div></div>';
      return;
    }
    var p = CF.person;
    var whoNo = /관리사/.test(String(CF.type || '')) ? '' : noOfPerson(p);
    who.className = 'cf-who';
    who.innerHTML = '<div><div class="big">' + (whoNo ? '<span class="chip no" style="margin-right:6px;vertical-align:middle">No.' + esc_(whoNo) + '</span>' : '') + esc_(p.n) + (p.j ? ' <span style="font-weight:500;color:#4b7a68">' + esc_(maskJ(p.j)) + '</span>' : '') + '</div>' +
      '<div class="sub">' + esc_([p.rg || '', p.st || '', (p.start ? p.start + '~' + (p.end || '') : '')].filter(Boolean).join(' · ')) + '</div></div>' +
      '<button class="x" id="cf_unpick">바꾸기</button>';
    q('#cf_unpick').onclick = function () {
      CF.person = null;
      renderWho();
      var qi = q('#cf_q'); if (qi) { qi.value = ''; qi.focus(); }
    };
  }
  function maskJ(j) {
    var d = digits(j);
    if (d.length < 8) return String(j || '');
    return d.slice(0, 6) + '-' + d.slice(6, 7) + '******';
  }
  function esc_(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* 이름 후보 */
  function showSug(qtxt) {
    var box = q('#cf_sug');
    if (!box) return;
    var text = String(qtxt || '').trim();
    if (!text || CF.person) { box.style.display = 'none'; box.innerHTML = ''; SUG = []; return; }
    if (!PPL && PPL_ST !== 'need' && PPL_ST !== 'err') {
      /* v64.8: 자료를 아직 못 받았으면 계약목록 몇 건만 먼저 보여 주지 않고 '불러오는 중'을 띄웁니다
         (예전에는 이 순간에 계약목록의 두어 명만 보여 '김' 검색에 2명만 나왔습니다) */
      PPL_ST = 'load';
      box.style.display = 'block';
      box.innerHTML = '<div class="none">이름 자료를 불러오는 중입니다…</div>';
      pplGet().then(function () {
        var b2 = q('#cf_q');
        if (b2 && b2.value.trim() && !CF.person) showSug(b2.value);
      });
      return;
    }
    var use = !!(CF && CF.type && CF.type.indexOf('관리사') >= 0);
    var list;
    if (use) {
      /* v64: 관리사님 계약서식은 산모가 아니라 관리사(관리사목록)에서 고릅니다 */
      list = [];
      workersAll().forEach(function (w) {
        if (!w || !w.n || w.n.indexOf(text) < 0) return;
        list.push({ n: w.n, j: w.j, b: birthOfJumin(w.j), ph: w.ph, ad: w.ad, from: '관리사', st: '' });
      });
      list.sort(function (a, b) {
        var ea = a.n === text ? 0 : (a.n.indexOf(text) === 0 ? 1 : 2);
        var eb = b.n === text ? 0 : (b.n.indexOf(text) === 0 ? 1 : 2);
        if (ea !== eb) return ea - eb;
        return a.n.localeCompare(b.n, 'ko');
      });
    } else {
      list = allPeople().filter(function (p) {
        if (!p || !p.n) return false;
        return p.n.indexOf(text) >= 0;
      });
      /* 이름이 정확히 같은 사람 → 이름이 그 글자로 시작 → 포함, 그다음 진행중·최근 */
      function rank(p) { return p.n === text ? 0 : (p.n.indexOf(text) === 0 ? 1 : 2); }
      list.sort(function (a, b) {
        var ea = rank(a), eb = rank(b);
        if (ea !== eb) return ea - eb;
        var sa = a.st === '진행중' ? 0 : 1, sb = b.st === '진행중' ? 0 : 1;
        if (sa !== sb) return sa - sb;
        return String(b.start || '').localeCompare(String(a.start || ''));
      });
    }
    var MAXSUG = 40;                       /* v64.4: '김'처럼 흔한 글자로도 시트의 산모·관리사가 빠짐없이 보이게 */
    SUG = list.slice(0, MAXSUG);
    SUG_TOTAL = list.length;
    if (!SUG.length && PPL_ST === 'load') {
      box.style.display = 'block';
      box.innerHTML = '<div class="none">이름 자료를 불러오는 중입니다…</div>';
      return;
    }
    if (!SUG.length) {
      box.style.display = 'block';
      box.innerHTML = '<div class="none">‘' + esc_(text) + '’ 로 찾은 사람이 없습니다.<br>이름이 맞는지 확인하거나, 그대로 두고 서류 위에서 직접 채울 수 있습니다.</div>';
      return;
    }
    box.style.display = 'block';
    box.innerHTML = (SUG_TOTAL > SUG.length
      ? '<div class="none" style="text-align:left;padding:6px 10px">' + SUG_TOTAL + '명 중 ' + SUG.length + '명 표시 — 글자를 더 넣어 좁혀 주세요</div>'
      : '') + SUG.map(function (p, i) {
      var jj = p.j ? maskJ(p.j) : (p.b ? p.b : '');
      var pno = (p.from === '관리사') ? '' : noOfPerson(p);
      var meta = (p.from === '관리사')
        ? [p.ph || '', p.ad || ''].filter(Boolean).join(' · ')   /* 주민번호는 앞에 이미 찍힙니다 */
        : [p.rg || '', (p.start ? p.start + ' ~ ' + (p.end || '') : ''), (p.days ? p.days + '일' : '')].filter(Boolean).join(' · ');
      return '<div class="s" data-i="' + i + '">' +
        '<div><div class="nm">' + (pno ? '<span class="chip no" style="margin-right:6px">No.' + esc_(pno) + '</span>' : '') + esc_(p.n) + '</div>' +
        '<div class="meta">' + esc_(jj || '주민번호 없음') + (meta ? ' · ' + esc_(meta) : '') + '</div></div>' +
        '<div class="rt">' + esc_(p.st || p.from || '') + '</div></div>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('.s'), function (n) {
      n.onclick = function () {
        var p = SUG[+n.getAttribute('data-i')];
        box.style.display = 'none';
        SUG_HOLD = true;
        try { q('#cf_q').blur(); } catch (e) { }
        setTimeout(function () { SUG_HOLD = false; }, 500);
        pick(p);
      };
    });
  }

  function pick(p) {
    CF.person = p;
    CF.filled = [];
    if (p.periods && p.periods.length > 1 && cfForm(CF.type) !== 'sejong') {
      choosePeriod(p, function (r) { fillPerson(p, r); });
      return;
    }
    fillPerson(p, null);
  }

  /* 같은 산모가 여러 기간(이월·재계약)이면 어느 기간으로 쓸지 고릅니다 */
  function choosePeriod(p, done) {
    var rows = p.periods.slice(0, 6);
    var sh = sheet('<h3>' + esc_(p.n) + ' · 기간 선택</h3>' +
      '<div class="sub">여러 건이 있습니다. 이 문서에 쓸 기간을 골라 주세요.</div>' +
      rows.map(function (r, i) {
        return '<div class="s" data-i="' + i + '" style="display:flex;gap:8px;align-items:center;padding:11px 4px;border-bottom:1px solid #f1f2f4;cursor:pointer">' +
          '<div><div style="font-weight:700;font-size:15px">' + (r.no ? '<span class="chip no" style="margin-right:6px">No.' + esc_(r.no) + '</span>' : '') + esc_(r.start || '') + ' ~ ' + esc_(r.end || '') + '</div>' +
          '<div style="font-size:12px;color:#6b7280;margin-top:2px">' + esc_([r.voucher || '', (r.days ? r.days + '일' : ''), r.worker || '', r.status || r.st || ''].filter(Boolean).join(' · ')) + '</div></div>' +
          '<div style="margin-left:auto;font-size:12px;color:#9ca3af">' + esc_(r.status || r.st || '') + '</div></div>';
      }).join('') +
      '<div class="row2"><button class="btn ghost" id="cf_pc">취소</button></div>');
    Array.prototype.forEach.call(sh.querySelectorAll('.s'), function (n) {
      n.onclick = function () { sh.remove(); done(rows[+n.getAttribute('data-i')]); };
    });
    sh.querySelector('#cf_pc').onclick = function () { sh.remove(); done(null); };
  }

  function fillPerson(p, rec) {
    /* 관리현황(계약·바우처 기준)에 기간이 있으면 그 기간을 먼저 씁니다 — 금액·관리사와 같은 출처 */
    if (!rec && p.periods && p.periods.length) {
      var m0 = p.periods[0];
      if (m0.start) p.start = m0.start;
      if (m0.end) p.end = m0.end;
      if (m0.days) p.days = String(m0.days).replace(/[^0-9]/g, '');
      if (m0.voucher) p.voucher = m0.voucher;
      if (m0.worker) { p.worker = m0.worker; p.w1 = String(m0.worker).split(',')[0].replace(/\([^)]*\)/g, '').trim(); }
    }
    if (rec) {
      if (rec.start) p.start = rec.start;
      if (rec.end) p.end = rec.end;
      if (rec.days) p.days = String(rec.days).replace(/[^0-9]/g, '');
      if (rec.worker) { p.worker = rec.worker; p.w1 = String(rec.worker).split(',')[0].replace(/\([^)]*\)/g, '').trim(); }
      if (rec.voucher) p.voucher = rec.voucher;
    }
    var d = CF.data;
    /* v76: 산모계약서 지사 자동 선택 — `관리현황` I열(바우처)·D열(지역)이 계룡이면 계룡,
          논산·부여 등 논산 관할이면 논산, 세종이면 세종 (문서 위 지사 셀렉터에서 바꿀 수 있습니다) */
    if (cfForm(CF.type) === 'sanmo') {
      var jj = jisaFromRec(p, rec);
      if (jj) CF.branch = jj;
    }
    d.name = p.n || '';
    d.phone = p.ph || '';
    d.address = p.ad || '';
    d.jumin = p.j || '';
    d.birth = p.b || birthOfJumin(p.j) || '';
    d.start = p.start || '';
    d.end = p.end || '';
    d.today = {};
    d.prefill = {};
    var form = cfForm(CF.type);
    /* 일수: 시트(관리현황 K열·예약현황 일수)가 있으면 그 값을 그대로 쓰고,
       없을 때만 주말·공휴일을 뺀 실제 근무일수로 셉니다(달력 날짜 차이로 세지 않습니다) */
    var days = Number(digits(p.days)) || Number(digits(rec && rec.days)) || 0;
    var wlist = pickWorkers(p, form);
    var who = wlist[0] ? wlist[0].n : '';
    var winfo = wlist[0] || null;

    if (form === 'sanmo') {
      d.prefill.birth = d.birth;
      /* v66: 이용유형(바우처)을 그대로 담아 둡니다 — 금액 유형 선택에서 지금 유형을 보여 주고,
         탄야깐 시트 최신화(payload.sheet.voucher)에도 그대로 실립니다 */
      if (p.voucher) d.prefill.voucher = p.voucher;
      var pr = p.voucher ? priceFor(p.voucher, days) : null;
      if (pr) {
        d.prefill.total = money(pr.total);
        d.prefill.gov = money(pr.gov);
        d.prefill.self = money(pr.self);
        /* 바우처 유형이 단축·표준·연장이면 그 기간 일수로 맞춥니다(금액과 일수가 어긋나지 않게) */
        if (!days && Number(pr.days)) days = Number(pr.days);
      } else if (Number(digits(p.total)) > 0) {
        /* 바우처가 아닌 일반 건 — 급여및매출현황 총매출이 곧 계약금액(정부지원 0) */
        var tot = Number(digits(p.total));
        d.prefill.total = money(tot);
        d.prefill.gov = '0';
        d.prefill.self = money(tot);
      }
      if (!days) days = workDays(d.start, d.end);
      d.prefill.days = days ? String(days) : '';
      d.prefill.worker = who;
      d.prefill.workerPhone = winfo ? winfo.ph : '';
      if (wlist[1]) { d.prefill.worker2 = wlist[1].n; d.prefill.workerPhone2 = wlist[1].ph; }
      /* 부가서비스(산모추가부담금) — 급여및매출현황 M열에 금액이 있으면 6쪽에 반영 */
      var addAmt = Number(digits(p.add));
      if (addAmt > 0) { d.prefill.add = money(addAmt); d.prefill.addMemo = p.addMemo || '부가서비스(산모추가부담금)'; }
      d.prefill.txn = window.txnAuto ? window.txnAuto(d.start) : '';
      d.prefill.jisa = sanmoBranch();     // v76: 지사(계룡/논산/세종)를 문서에 남깁니다
      markFilled(['birth', 'p:birth', 'p:days', 'p:total', 'p:gov', 'p:self', 'p:worker', 'p:workerPhone', 'p:worker2', 'p:workerPhone2', 'p:txn', 'name', 'phone', 'address', 'startY', 'startM', 'startD', 'endY', 'endM', 'endD']);
    } else if (form === 'close') {
      var per = (d.start && d.end) ? (d.start + ' ~ ' + d.end) : '';
      var ep = ymdParts(d.end), ap = ymdParts(d.start);
      d.prefill.user = p.n;
      d.prefill.phone = d.phone;
      d.prefill.worker = who;
      if (p.voucher) d.prefill.voucher = p.voucher;
      if (days) d.prefill.term = days + '일';
      d.prefill.endY = ep.y; d.prefill.endM = ep.m; d.prefill.endD = ep.d;
      d.prefill.applyY = ap.y; d.prefill.applyM = ap.m; d.prefill.applyD = ap.d;
      d.prefill.startDate = d.start; d.prefill.endDate = d.end;
      d.prefill.beforePeriod = per; d.prefill.afterPeriod = per;
      d.prefill.beforeWorker = who; d.prefill.afterWorker = '변동없음';
      markFilled(['p:user', 'p:phone', 'p:worker', 'p:voucher', 'p:term', 'p:endY', 'p:endM', 'p:endD', 'p:applyY', 'p:applyM', 'p:applyD', 'p:beforePeriod', 'p:afterPeriod', 'p:beforeWorker', 'p:afterWorker', 'name', 'phone', 'startY', 'startM', 'startD', 'endY', 'endM', 'endD']);
    } else {
      /* 관리사 계약서식 — 계약기간은 오늘부터 10개월(2026-12-28 예찬님 지시), 서류 위에서 고칠 수 있습니다 */
      d.name = String(p.n || '').replace(/\d+$/, '');     /* 관리사목록 동명이인 구분 숫자(김용미66)는 서류에 쓰지 않습니다 */
      if (!d.start) d.start = todayStr();
      if (!d.end) d.end = addMonths(d.start, 10);
      markFilled(['name', 'jumin', 'phone', 'address', 'startY', 'startM', 'startD', 'endY', 'endM', 'endD']);
    }
    renderWho();
    renderDoc();
    /* 계약목록에 있던 사람이면 그 문서의 금액·관리사를 그대로 가져옵니다 */
    if (p.token) fetchPrefill(p.token);
  }
  function markFilled(list) { CF.filled = (CF.filled || []).concat(list); }

  function fetchPrefill(token) {
    window.api({ action: 'get', token: token }).then(function (r) {
      if (!r || !r.ok || !r.contract) return;
      var pf = r.contract.prefill || {};
      var d = CF.data;
      ['days', 'total', 'gov', 'self', 'add', 'addMemo', 'worker', 'workerPhone', 'worker2', 'workerPhone2', 'voucher', 'term'].forEach(function (k) {
        if (pf[k] && !d.prefill[k]) { d.prefill[k] = pf[k]; markFilled(['p:' + k]); }
      });
      /* 기존 문서의 일수('15일')가 있으면 달력으로 센 값 대신 그 값을 씁니다 */
      var pfDays = Number(digits(pf.days || pf.term));
      if (pfDays && cfForm(CF.type) === 'sanmo' && !Number(digits(p.days))) {
        d.prefill.days = String(pfDays); markFilled(['p:days']);
      }
      if (cfForm(CF.type) === 'sanmo' && !d.prefill.txn && window.txnAuto) d.prefill.txn = window.txnAuto(d.start);
      renderDoc();
    }).catch(function () { });
  }

  /* ------------------------------ 서류 그리기 ------------------------------ */
  function renderDoc() {
    var box = q('#cf_doc');
    if (!box) return;
    var form = cfForm(CF.type);
    if (form === 'custom') {
      box.innerHTML = '<div class="cf-hint">내가 만든 양식입니다. 자동입력 항목 말고 따로 적을 값이 있으면 아래에 채워 주세요.</div>' +
        '<div id="cf_vars" style="margin:0 12px"></div>' +
        '<div style="margin:12px"><button class="btn" id="cf_custom">이 양식으로 링크 만들기</button></div>';
      q('#cf_custom').onclick = create;
      if (CF.tplId && window.CustomDoc && CustomDoc.getTemplate) {
        CustomDoc.getTemplate(CF.tplId).then(function (r) {
          var hole = q('#cf_vars');
          if (!hole || !r || !r.ok) return;
          var skip = ['이름', '성명', '연락처', '전화', '휴대폰', '시작일', '계약시작', '종료일', '계약종료', '기간', '작성일'];
          var vars = ((r.template || {}).vars || []).filter(function (v) { return skip.indexOf(v) < 0; });
          if (!vars.length) return;
          hole.innerHTML = vars.map(function (v) {
            return '<div style="margin-bottom:8px"><div style="font-size:12px;color:#6b7280;margin:2px 0 4px">' + esc_(v) + '</div>' +
              '<input class="cf-var" data-var="' + esc_(v) + '" placeholder="' + esc_(v) + '" style="width:100%;box-sizing:border-box;border:1px solid #d1d5db;border-radius:10px;padding:10px;font-size:16px"></div>';
          }).join('');
        }).catch(function () { });
      }
      return;
    }
    var branch = cfBranch(CF.type);
    setDocPdf(form);
    var pages = pagesOf(form, branch);
    var fields = fieldsOf(form, branch).filter(function (f) { return pages.indexOf(f.p) >= 0; });
    DOC = { pages: pages, fields: fields, form: form, els: {}, branch: branch };
    box.innerHTML = '<div class="cf-hint" id="cf_hint">서류 위 값을 <b>누르면</b> 그 자리에서 고칩니다 · 날짜 칸은 년·월·일 고르기 · 금액 칸은 유형 고르기 · <span style="color:#1d6f5a">파란 점선</span> = 자동으로 채운 값</div>' +
      '<div class="docwrap" id="cf_pages" style="display:flex;flex-direction:column;align-items:center;gap:14px"></div>';
    var pv = q('#cf_pages');
    var head = '';
    if (form === 'contract') {
      head = '<div style="margin:0 12px 8px;display:flex;gap:8px;align-items:center;font-size:13px">' +
        '<span style="color:#6b7280">지사</span>' +
        '<select id="cf_branch" class="cf-type" style="max-width:none">' +
        '<option value="계룡+논산">계룡 + 논산 (한 통 7쪽)</option><option value="계룡">계룡만</option><option value="논산">논산만</option></select></div>';
    }
    if (form === 'sanmo') {
      head = '<div style="margin:0 12px 8px;display:flex;gap:8px;align-items:center;font-size:13px">' +
        '<span style="color:#6b7280">지사</span>' +
        '<select id="cf_branch" class="cf-type" style="max-width:none">' +
        '<option value="계룡">가온누리산후도우미 (계룡)</option>' +
        '<option value="논산">가온누리산후도우미 (논산)</option>' +
        '<option value="세종">봄다움산후도우미 (세종)</option></select></div>';
    }
    var job = Promise.all(pages.map(function (p) { return pageImg(p); }));
    job.then(function (imgs) {
      var pv2 = q('#cf_pages');
      if (!pv2) return;
      pv2.innerHTML = head;
      pages.forEach(function (pno, i) {
        var page = document.createElement('div');
        page.className = 'page';
        page.setAttribute('data-p', pno);
        page.innerHTML = '<img class="pgimg" alt="서류 ' + (i + 1) + '쪽"><div class="ovl"></div>' +
          '<div class="pglabel">' + (i + 1) + ' / ' + pages.length + '</div>';
        page.querySelector('img').src = imgs[i];
        pv2.appendChild(page);
        var ovl = page.querySelector('.ovl');
        fields.filter(function (f) { return f.p === pno; }).forEach(function (f) { ovl.appendChild(fieldNode(f)); });
      });
      var bs = q('#cf_branch');
      if (bs) {
        bs.value = (form === 'contract') ? cfBranch(CF.type) : sanmoBranch();
        bs.onchange = function () {
          CF.branch = this.value;
          if (CF.data.prefill) CF.data.prefill.jisa = this.value;   // v76: 지사를 prefill 에도 남깁니다(계룡/논산/세종)
          renderDoc();
        };
      }
      layout();
      if (CF.person) {
        var target = null;
        for (var q2 = 0; q2 < pages.length; q2++) {
          if (fields.some(function (f) { return f.p === pages[q2] && f.t === 'text'; })) { target = pages[q2]; break; }
        }
        var node = target && q('#cf_pages .page[data-p="' + target + '"]');
        if (node && node.scrollIntoView) setTimeout(function () { node.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120);
      }
    }).catch(function () {
      var b = q('#cf_doc');
      if (b) b.innerHTML = '<div class="cf-hint" style="color:#b91c1c">서류를 불러오지 못했습니다. 새로고침해 주세요.</div>';
    });
  }

  function fieldNode(f) {
    var st = 'left:' + (f.x / 595 * 100).toFixed(4) + '%;top:' + (f.y / 841 * 100).toFixed(4) + '%;' +
      'width:' + (f.w / 595 * 100).toFixed(4) + '%;height:' + (f.h / 841 * 100).toFixed(4) + '%;';
    var node;
    if (f.t === 'text') {
      var calc = isCalc(f);
      var dt = dateTargetOf(f);          /* v66: 날짜 칸 — 누르면 고르기 시트 */
      var mt = dt ? '' : moneyTargetOf(f); /* v66: 금액·일수·유형 칸 — 누르면 유형 고르기 */
      var v = valOf(f);
      node = document.createElement('div');
      node.className = 'f txt edf' + (f.padr ? ' ta-r' : '') + (f.ctr ? ' ta-c' : '') + (calc ? ' calc' : '') +
        (dt ? ' date' : '') + (mt ? ' money' : '') + (v ? '' : ' empty') + (calc || !isAuto(f) ? '' : ' auto');
      node.setAttribute('style', st);
      node.innerHTML = '<span class="val"></span>';
      node.querySelector('.val').textContent = v;
      node.setAttribute('data-f', f.id);
      if (dt) node.onclick = function () { openDateSheet(dt); };
      else if (mt) node.onclick = function () { openMoneySheet(f, mt); };
      else if (!calc) node.onclick = function () { edit(f); };
    } else if (f.t === 'sign') {
      /* v64.1: 서명 영역도 수신자 화면과 같은 점선 박스로 표시합니다(예전에는 빨간 '서명' 글자만 보였습니다) */
      node = document.createElement('div');
      node.className = 'f sign edf';
      node.setAttribute('style', st);
      node.innerHTML = '<span class="box"></span><span class="lbl">서명</span><img alt="">';
    } else {
      node = document.createElement('div');
      node.className = 'f ' + (f.t === 'radio' ? 'radio' : 'chk') + ' edf';
      node.setAttribute('style', st);
      if (f.t === 'radio' && f.rows) {
        f.rows.forEach(function () {
          var o = document.createElement('div');
          o.className = 'opt';
          o.innerHTML = '<span class="box"></span>';
          node.appendChild(o);
        });
      } else {
        node.innerHTML = '<span class="box"></span>';
      }
    }
    DOC.els[f.id] = node;
    return node;
  }

  function refreshValues() {
    DOC.fields.forEach(function (f) {
      if (f.t !== 'text') return;
      var n = DOC.els[f.id];
      if (!n) return;
      var v = valOf(f);
      n.querySelector('.val').textContent = v;
      n.classList.toggle('empty', !v && !isCalc(f));
      n.classList.toggle('auto', !isCalc(f) && isAuto(f));
      fitField(f, n);
      n.classList.remove('once');
      void n.offsetWidth;
      n.classList.add('once');
    });
  }

  function fitField(f, n) {
    var k = DOC.k || 1;
    var v = valOf(f);
    var size = window.fitFont ? window.fitFont(v, f.w, f.h) : Math.min(f.h * 0.64, 11.5);
    var sp = n.querySelector('.val');
    if (sp) sp.style.fontSize = (size * k).toFixed(2) + 'px';
    if (f.padr) n.style.paddingRight = (f.padr * k).toFixed(2) + 'px';
  }

  function layout() {
    var wrap = q('#cf_pages');
    if (!wrap) return;
    var avail = Math.min((document.querySelector('#cf_doc') || {}).clientWidth - 20 || window.innerWidth - 24, 660);
    var pageW = Math.max(240, Math.round(avail));
    var k = pageW / 595;
    DOC.k = k;
    Array.prototype.forEach.call(wrap.querySelectorAll('.page'), function (p) {
      p.style.setProperty('--pw', pageW + 'px');
      p.style.setProperty('--k', k);
    });
    DOC.fields.forEach(function (f) {
      var n = DOC.els[f.id];
      if (!n) return;
      if (f.t === 'text') fitField(f, n);
      else if (f.t === 'radio') layoutRadio(f, n, k);
    });
  }
  function layoutRadio(f, n, k) {
    var wpx = f.bw * k, hpx = f.bh * k;
    var left = (f.bx - f.x) * k, pitch = 1e9;
    for (var i = 1; i < f.rows.length; i++) {
      var d = Math.abs(f.rows[i] - f.rows[i - 1]);
      if (d > 0 && d < pitch) pitch = d;
    }
    if (!isFinite(pitch) || pitch === 1e9) pitch = f.gap || 16;
    var rowH = pitch * k * 0.96;
    Array.prototype.forEach.call(n.children, function (o, i) {
      var cy = (f.rows[i] - f.y) * k;
      o.style.top = (cy - rowH / 2).toFixed(2) + 'px';
      o.style.height = rowH.toFixed(2) + 'px';
      var box = o.querySelector('.box');
      box.style.width = wpx.toFixed(2) + 'px';
      box.style.height = hpx.toFixed(2) + 'px';
      box.style.left = left.toFixed(2) + 'px';
    });
  }

  /* ------------------------------ 값 고치기 ------------------------------ */
  function sheet(html) {
    var s = document.createElement('div');
    s.className = 'cf-sheet';
    s.innerHTML = '<div class="panel">' + html + '</div>';
    document.body.appendChild(s);
    s.addEventListener('click', function (e) { if (e.target === s) s.remove(); });
    return s;
  }

  /* ── v66 ③ 날짜 고르기 시트 ──
     풀캘린더(작은 달력)를 쓰지 않고, 손가락으로 누르기 쉬운 큰 '년·월·일' 선택칸과
     자주 쓰는 날짜 버튼(오늘·내일·1주 뒤…)으로 고릅니다. 서명일(작성일)도 이걸로 고칩니다. */
  function openDateSheet(dt) {
    var cur = dateValOf(dt.k);
    if (!dateOk(cur)) cur = todayStr();
    var y0 = +cur.slice(0, 4), m0 = +cur.slice(5, 7), d0 = +cur.slice(8, 10);
    var nowY = new Date().getFullYear();
    var from = Math.min(y0, nowY) - 2, to = Math.max(y0, nowY) + 6;
    var yrs = '', mons = '';
    for (var y = from; y <= to; y++) yrs += '<option value="' + y + '"' + (y === y0 ? ' selected' : '') + '>' + y + '년</option>';
    for (var m = 1; m <= 12; m++) mons += '<option value="' + m + '"' + (m === m0 ? ' selected' : '') + '>' + m + '월</option>';
    var sh = sheet('<h3>' + esc_(dt.label) + '</h3>' +
      '<div class="sub">년·월·일을 눌러 고르면 서류 칸에 채워집니다. 아래 버튼으로 한 번에 고를 수도 있습니다.</div>' +
      '<div class="cf-dbig" id="cf_dbig"></div>' +
      '<div class="cf-drow">' +
        '<select id="cf_dy" aria-label="년">' + yrs + '</select>' +
        '<select id="cf_dm" aria-label="월">' + mons + '</select>' +
        '<select id="cf_dd" aria-label="일"></select>' +
      '</div>' +
      '<div class="cf-pick cf-dquick">' +
        '<button type="button" data-add="0">오늘</button>' +
        '<button type="button" data-add="1">내일</button>' +
        '<button type="button" data-add="-1">어제</button>' +
        '<button type="button" data-add="7">1주 뒤</button>' +
        '<button type="button" data-add="15">15일 뒤</button>' +
        '<button type="button" data-addm="10">10개월 뒤</button>' +
        '<button type="button" data-add="365">1년 뒤</button>' +
      '</div>' +
      '<div class="row2"><button class="btn ghost" id="cf_dc">취소</button><button class="btn" id="cf_do">적용</button></div>');
    var sy = sh.querySelector('#cf_dy'), sm = sh.querySelector('#cf_dm'), sd = sh.querySelector('#cf_dd'), big = sh.querySelector('#cf_dbig');
    var sel = { d: d0 };
    function lastDay(y, m) { return new Date(y, m, 0).getDate(); }
    function paint() {
      var yy = +sy.value, mm = +sm.value, maxd = lastDay(yy, mm);
      if (sel.d > maxd) sel.d = maxd;
      var opts = '';
      for (var i = 1; i <= maxd; i++) opts += '<option value="' + i + '"' + (i === sel.d ? ' selected' : '') + '>' + i + '일</option>';
      sd.innerHTML = opts;
      var dv = new Date(yy, mm - 1, sel.d);
      var n0 = new Date();
      var diff = Math.round((dv - new Date(n0.getFullYear(), n0.getMonth(), n0.getDate())) / 86400000);
      var tail = diff === 0 ? ' · 오늘' : (diff === 1 ? ' · 내일' : (diff === -1 ? ' · 어제' : ''));
      big.innerHTML = '<b>' + yy + '년 ' + mm + '월 ' + sel.d + '일</b><span>(' + DOW[dv.getDay()] + ')' + tail + '</span>';
    }
    sy.onchange = paint;
    sm.onchange = paint;
    sd.onchange = function () { sel.d = +sd.value; paint(); };
    Array.prototype.forEach.call(sh.querySelectorAll('.cf-dquick button'), function (b) {
      b.onclick = function () {
        var t = new Date();
        var addm = Number(b.getAttribute('data-addm')) || 0;
        if (addm) {          /* v78: 달력 월 기준(10개월 뒤) — 그 달에 없는 날은 말일로 */
          var y0 = t.getFullYear(), m0 = t.getMonth() + addm;
          y0 += Math.floor(m0 / 12); m0 = ((m0 % 12) + 12) % 12;
          var ld = new Date(y0, m0 + 1, 0).getDate();
          t = new Date(y0, m0, Math.min(t.getDate(), ld));
        } else {
          t.setDate(t.getDate() + (Number(b.getAttribute('data-add')) || 0));
        }
        sy.value = String(t.getFullYear());
        sm.value = String(t.getMonth() + 1);
        sel.d = t.getDate();
        paint();
      };
    });
    paint();
    sh.querySelector('#cf_dc').onclick = function () { sh.remove(); };
    sh.querySelector('#cf_do').onclick = function () {
      var iso = ymdJoin(sy.value, sm.value, sd.value);
      sh.remove();
      if (!dateOk(iso)) return;
      putDate(dt.k, iso);
      if (window.toast) toast(dt.label + ': ' + iso + ' 로 채웠습니다');
    };
  }

  /* ── v66 ④ 금액·유형 시트 ──
     바우처 유형(A-통합-➀형 …)과 기간(단축·표준·연장)을 고르면 단가표의
     총액·정부지원금·본인부담금·일수가 함께 채워집니다. 직접 적으면 바로 다시 계산됩니다. */
  function openMoneySheet(f, kind) {
    var d = CF && CF.data ? CF.data : { prefill: {} };
    var pf = d.prefill = d.prefill || {};
    var curV = String(pf.voucher || '');
    var curT = typeByCode(curV);
    var curIdx = typePeriodIdx(curV);
    var ts = (PPL && PPL.types) || [];
    var grid = '';
    if (ts.length) {
      var order = {}, letters = [];
      ts.forEach(function (t) {
        var L = String(t.code || '').charAt(0) || '·';
        if (!order[L]) { order[L] = []; letters.push(L); }
        order[L].push(t);
      });
      letters.forEach(function (L) {
        grid += '<div class="cf-vrow"><span class="cf-vl">' + esc_(L) + '</span><div class="cf-vb">' +
          order[L].map(function (t) {
            var on = (curT && t.code === curT.code) ? ' on' : '';
            var short = String(t.code || '').replace(/^[A-Za-z]-/, '');
            return '<button type="button" class="cf-vt' + on + '" data-code="' + esc_(t.code) + '">' + esc_(short) + '</button>';
          }).join('') + '</div></div>';
      });
    } else {
      grid = '<div class="sub">유형·단가 자료를 불러오지 못했습니다. 아래 칸에 금액을 직접 적어 주세요.</div>';
    }
    var direct;
    if (kind === 'voucher') {
      direct = '<input id="cf_nv" value="' + esc_(curV) + '" placeholder="예) A-통합-➀형 연장" autocomplete="off">';
    } else if (kind === 'days') {
      direct = '<div class="cf-numrow">' +
        '<label>서비스 일수<input id="cf_nd" inputmode="numeric" value="' + esc_(pf.days || '') + '" placeholder="15"></label>' +
        '<label>총액<input id="cf_nt" inputmode="numeric" value="' + esc_(pf.total || '') + '" placeholder="0"></label></div>';
    } else {
      direct = '<div class="cf-numrow">' +
        '<label>총액<input id="cf_nt" inputmode="numeric" value="' + esc_(pf.total || '') + '" placeholder="0"></label>' +
        '<label>정부지원<input id="cf_ng" inputmode="numeric" value="' + esc_(pf.gov || '') + '" placeholder="0"></label>' +
        '<label>본인부담<input id="cf_ns" inputmode="numeric" value="' + esc_(pf.self || '') + '" placeholder="0"></label></div>';
    }
    function periodsHtml(t) {
      var ds = t.days || [], pr = t.price || [], sl = t.self || [];
      var same = (typeByCode(pf.voucher) || {}).code === t.code;
      var idx = same ? typePeriodIdx(pf.voucher) : -1;
      return '<div class="cf-lbl">기간 <span>' + esc_(t.code) + '</span></div><div class="cf-vdays">' +
        ds.map(function (dn, i) {
          return '<button type="button" class="cf-vp' + (i === idx ? ' on' : '') + '" data-code="' + esc_(t.code) + '" data-idx="' + i + '">' +
            '<b>' + PERIOD_LB[i] + ' ' + dn + '일</b>' +
            '<span>총 ' + money(pr[i]) + '원</span>' +
            '<span class="s">본인부담 ' + money(sl[i]) + '원</span></button>';
        }).join('') + '</div>';
    }
    var sh = sheet('<h3>금액 · 유형 선택</h3>' +
      '<div class="sub">바우처 유형과 기간을 고르면 총액·정부지원금·본인부담금·일수가 함께 채워집니다. 다르면 아래에서 직접 고칠 수 있습니다.</div>' +
      (ts.length ? '<div class="cf-lbl">바우처 유형</div>' + grid : grid) +
      '<div id="cf_vdays">' + (curT ? periodsHtml(curT) : '<div class="sub" style="margin-top:4px">유형을 고르면 기간과 금액이 나옵니다.</div>') + '</div>' +
      '<div class="cf-lbl">직접 입력</div>' + direct +
      '<div class="row2"><button class="btn ghost" id="cf_mc">취소</button><button class="btn" id="cf_mo">적용</button></div>');
    function fillDoc() { recalc(); refreshValues(); }
    function applyPeriod(code, i) {
      var t = typeByCode(code);
      if (!t) return;
      var dn = Number((t.days || [])[i] || 0);
      var tot = Number((t.price || [])[i] || 0), gov = Number((t.gov || [])[i] || 0);
      var slf = (t.self || [])[i];
      slf = (slf == null || slf === '') ? (tot - gov) : Number(slf);
      pf.voucher = t.code + ' ' + PERIOD_LB[i];
      if (kind !== 'voucher') {
        if (dn) pf.days = String(dn);
        pf.total = money(tot); pf.gov = money(gov); pf.self = money(slf);
        CF.autoDays = false;
      }
      CF.lastMoney = '';
      fillDoc();
      sh.remove();
      if (window.toast) {
        toast(t.code + ' ' + PERIOD_LB[i] + ' 으로 채웠습니다' +
          (kind !== 'voucher' ? ' · ' + (dn ? dn + '일 · ' : '') + '총 ' + money(tot) + '원' : ''));
      }
    }
    function bindPeriods() {
      Array.prototype.forEach.call(sh.querySelectorAll('.cf-vp'), function (b) {
        b.onclick = function () { applyPeriod(b.getAttribute('data-code'), +b.getAttribute('data-idx')); };
      });
    }
    Array.prototype.forEach.call(sh.querySelectorAll('.cf-vt'), function (b) {
      b.onclick = function () {
        var t = typeByCode(b.getAttribute('data-code'));
        if (!t) return;
        curT = t;
        Array.prototype.forEach.call(sh.querySelectorAll('.cf-vt'), function (x) {
          x.classList.toggle('on', x === b);
        });
        sh.querySelector('#cf_vdays').innerHTML = periodsHtml(t);
        bindPeriods();
      };
    });
    bindPeriods();
    sh.querySelector('#cf_mc').onclick = function () { sh.remove(); };
    sh.querySelector('#cf_mo').onclick = function () {
      if (kind === 'voucher') {
        pf.voucher = String((sh.querySelector('#cf_nv') || {}).value || '').trim();
      } else if (kind === 'days') {
        var nd = sh.querySelector('#cf_nd'), nt2 = sh.querySelector('#cf_nt');
        pf.days = digits(nd ? nd.value : '');
        CF.autoDays = false;
        if (nt2) pf.total = money(nt2.value);
      } else {
        var it = sh.querySelector('#cf_nt'), ig = sh.querySelector('#cf_ng'), isf = sh.querySelector('#cf_ns');
        pf.total = money(it ? it.value : '');
        pf.gov = money(ig ? ig.value : '');
        pf.self = money(isf ? isf.value : '');
      }
      CF.lastMoney = '';
      fillDoc();
      sh.remove();
    };
  }

  function edit(f) {
    var label = labelOf(f);
    var v = valOf(f);
    var s = slotOf(f);
    var moneyField = /^(total|gov|self|add)$/.test(s.pf || '') || /금액|부담|지원/.test(label);
    var nf = isNameSrc(f) ? nameFields().length : 0;     /* v66: 같은 이름이 들어가는 칸 수 */
    var sh = sheet(
      '<h3>' + esc_(label) + '</h3>' +
      '<div class="sub">' + (isCalc(f) ? '자동으로 계산되는 칸입니다.' : (isAuto(f) ? '자동으로 채운 값입니다. 그대로 두거나 고칠 수 있습니다.' : '서류에 인쇄될 값을 적어 주세요.')) + '</div>' +
      (nf > 1 ? '<div class="cf-link">성명·신청인·이용자명처럼 같은 이름이 들어가는 칸 <b>' + nf + '곳</b>에 함께 채웁니다.</div>' : '') +
      '<input id="cf_v" value="' + esc_(v) + '" inputmode="' + (moneyField ? 'numeric' : 'text') + '" autocomplete="off">' +
      (nf > 1 ? '<label class="cf-only"><input type="checkbox" id="cf_only"' + (String((CF.data.prefill || {})['ov_' + f.id] || '') ? ' checked' : '') + '> 이 칸만 다르게 적기</label>' : '') +
      (moneyField ? '<div class="cf-pick"><button data-k="clear">지우기</button></div>' : '') +
      '<div class="row2"><button class="btn ghost" id="cf_c">취소</button><button class="btn" id="cf_o">적용</button></div>');
    var inp = sh.querySelector('#cf_v');
    var chk = sh.querySelector('#cf_only');
    setTimeout(function () { try { inp.focus(); inp.select(); } catch (e) { } }, 80);
    function go() {
      apply(f, inp.value, { only: !!(chk && chk.checked) });
      sh.remove();
    }
    sh.querySelector('#cf_c').onclick = function () { sh.remove(); };
    sh.querySelector('#cf_o').onclick = go;
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    Array.prototype.forEach.call(sh.querySelectorAll('.cf-pick button'), function (b) {
      b.onclick = function () { inp.value = ''; inp.focus(); };
    });
  }

  function apply(f, raw, opt) {
    var v = String(raw == null ? '' : raw).trim();
    var s = slotOf(f);
    var isName = isNameSrc(f);
    if (s.pf && /^(total|gov|self|add)$/.test(s.pf)) v = money(v);
    CF.lastMoney = s.pf || '';
    if (s.pf === 'days') { v = String(digits(v)); CF.autoDays = false; }
    if (s.pf === 'txn') CF.txnManual = true;          /* 거래번호를 직접 고쳤으면 시작일이 바뀌어도 그대로 둡니다 */
    if (s.pf === 'beforePeriod') CF.autoBefore = false;
    if (s.pf === 'afterPeriod') CF.autoAfter = false;
    if (s.pf && /^(end|apply)[YMD]$/.test(s.pf)) v = digits(v).slice(0, /Y$/.test(s.pf) ? 4 : 2);
    if (!(CF.data.prefill)) CF.data.prefill = {};
    /* '이 칸만 다르게'는 공통 이름(d.name·prefill.user)을 건드리지 않습니다 */
    if (!(isName && opt && opt.only)) setSlot(f, v);
    /* v66: 성명·신청인·이용자명 — 한 칸만 적어도 같은 이름이 들어가는 칸이 함께 채워집니다.
       [이 칸만 다르게 적기]를 고르면 그 칸 id 로만 저장해 다른 칸은 그대로 둡니다. */
    if (isName) {
      if (opt && opt.only) {
        CF.data.prefill['ov_' + f.id] = v;
      } else {
        CF.data.prefill['ov_' + f.id] = '';
        CF.data.name = v;
        CF.data.prefill.user = v;
        if (CF.person) CF.person.n = v;
        var nf = nameFields();
        nf.forEach(function (x) { if (x.id !== f.id) CF.data.prefill['ov_' + x.id] = ''; });
        if (nf.length > 1 && window.toast) toast('같은 이름이 들어가는 ' + nf.length + '곳에 함께 넣었습니다');
      }
    }
    recalc();
    refreshValues();
  }

  /* 금액·일수가 바뀌면 계산 칸과 연결된 칸을 다시 계산합니다 */
  function recalc() {
    var d = CF.data, pf = d.prefill;
    /* 금액은 셋이 서로 맞도록: 총액을 고치면 본인부담, 본인부담을 고치면 총액을 다시 셉니다 */
    var t = Number(digits(pf.total)), g = Number(digits(pf.gov)), sf = Number(digits(pf.self));
    if (CF.lastMoney === 'total' && digits(pf.total) && digits(pf.gov)) {
      pf.self = money(Math.max(0, t - g));
    } else if (CF.lastMoney === 'gov' && digits(pf.total) && digits(pf.gov)) {
      pf.self = money(Math.max(0, t - g));
    } else if (CF.lastMoney === 'self' && digits(pf.gov) && digits(pf.self)) {
      pf.total = money(g + sf);
    } else if (!digits(pf.self) && digits(pf.total) && digits(pf.gov)) {
      pf.self = money(t - g);
    }
    CF.lastMoney = '';
    /* 일수는 시트의 실제 근무일수를 그대로 둡니다 — 비어 있을 때만 날짜로 셈 */
    if (cfForm(CF.type) === 'sanmo' && !digits(pf.days)) {
      var dd = daysBetween(d.start, d.end);
      if (dd) pf.days = String(dd);
    }
    if (cfForm(CF.type) === 'sanmo' && !digits(pf.txn) && window.txnAuto) pf.txn = window.txnAuto(d.start);
    if (cfForm(CF.type) === 'close') {
      var per = (d.start && d.end) ? (d.start + ' ~ ' + d.end) : '';
      if (per) {
        if (CF.autoBefore !== false) pf.beforePeriod = per;
        if (CF.autoAfter !== false) pf.afterPeriod = per;
      }
    }
  }

  /* ------------------------------ 미리보기 ------------------------------ */
  function preview() {
    var form = cfForm(CF.type);
    if (form === 'custom') { if (window.toast) toast('내가 만든 양식은 링크를 만든 뒤 미리보기로 확인해 주세요'); return; }
    var box = document.createElement('div');
    box.className = 'cf-pv';
    box.innerHTML = '<div class="bar"><span>' + esc_(CF.type) + ' 미리보기</span>' +
      '<span style="font-size:12px;color:#6b7280;margin-left:8px">점선 = 서명·체크 자리</span>' +
      '<button class="x">닫기</button></div><div class="body"></div>';
    document.body.appendChild(box);
    box.querySelector('.x').onclick = function () { box.remove(); };
    var wrap = document.createElement('div');
    wrap.className = 'docwrap';
    wrap.style.padding = '0 10px';
    box.querySelector('.body').appendChild(wrap);

    var pages = DOC.pages.slice(0);
    var fields = DOC.fields.slice(0);
    setDocPdf(form);
    wrap.innerHTML = '';
    Promise.all(pages.map(function (p) { return pageImg(p); })).then(function (imgs) {
      var pageW = Math.min(window.innerWidth - 40, 660);
      var k = pageW / 595;
      pages.forEach(function (pno, i) {
        var page = document.createElement('div');
        page.className = 'page';
        page.style.setProperty('--pw', pageW + 'px');
        page.style.setProperty('--k', k);
        page.innerHTML = '<img class="pgimg" alt=""><div class="ovl"></div><div class="pglabel">' + (i + 1) + ' / ' + pages.length + '</div>';
        page.querySelector('img').src = imgs[i];
        wrap.appendChild(page);
        var ovl = page.querySelector('.ovl');
        fields.filter(function (f) { return f.p === pno; }).forEach(function (f) {
          var pos = 'left:' + (f.x / 595 * 100).toFixed(4) + '%;top:' + (f.y / 841 * 100).toFixed(4) + '%;' +
            'width:' + (f.w / 595 * 100).toFixed(4) + '%;height:' + (f.h / 841 * 100).toFixed(4) + '%;';
          if (f.t !== 'text') {
            /* v64.2: 미리보기에도 서명·체크 자리를 수신자 화면과 같은 점선 박스로 보여 줍니다 */
            var nf = document.createElement('div');
            nf.className = 'f ' + (f.t === 'sign' ? 'sign' : (f.t === 'radio' ? 'radio' : 'chk'));
            nf.setAttribute('style', pos + 'pointer-events:none;');
            nf.innerHTML = (f.t === 'sign') ? '<span class="box"></span><span class="lbl">서명</span>' : '<span class="box"></span>';
            ovl.appendChild(nf);
            return;
          }
          var n = document.createElement('div');
          n.className = 'f txt' + (f.padr ? ' ta-r' : '') + (f.ctr ? ' ta-c' : '');
          n.setAttribute('style', pos);
          var v = valOf(f);
          n.innerHTML = '<span class="val"></span>';
          n.querySelector('.val').textContent = v;
          var size = window.fitFont ? window.fitFont(v, f.w, f.h) : f.h * 0.6;
          n.querySelector('.val').style.fontSize = (size * k).toFixed(2) + 'px';
          if (f.padr) n.style.paddingRight = (f.padr * k).toFixed(2) + 'px';
          ovl.appendChild(n);
        });
      });
    }).catch(function () { });
  }

  /* ------------------------------ 링크 만들기 ------------------------------ */
  function checkAll() {
    var d = CF.data, form = cfForm(CF.type), miss = [];
    if (!String(d.name || '').trim()) miss.push('받는 분 성명');
    if (form === 'contract' || form === 'sejong') {
      if (!/^\d{6}-?\d{7}$/.test(digits(d.jumin))) miss.push('주민등록번호');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.start || '')) miss.push('계약 시작일');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.end || '')) miss.push('계약 종료일');
    }
    if (form === 'sanmo') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.start || '')) miss.push('계약 시작일');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.end || '')) miss.push('계약 종료일');
      ['total', 'gov', 'self'].forEach(function (k) {
        if (!digits(d.prefill[k])) miss.push(k === 'total' ? '총 금액' : (k === 'gov' ? '정부지원금' : '본인부담금'));
      });
    }
    if (form === 'close') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.end || '')) miss.push('서비스 종료일');
      if (!String(d.prefill.applyY || '').match(/^\d{4}$/)) miss.push('변경 적용일');
    }
    return miss;
  }

  /* v65.1: 계약서에 실제로 적힌 값을 'sheet' 키로 함께 보냅니다.
     지금 전자서명 서버는 이 키를 쓰지 않습니다(무시). 계약서 내용으로 시트(관리현황·공유시트)를
     최신화할 때 그대로 읽어 쓸 수 있도록 값만 실어 둡니다 — 백엔드 반영은 탄야깐 측 작업입니다. */
  function sheetVals() {
    var d = CF.data, pf = d.prefill || {};
    function n(v) { return String(digits(v || '')); }
    return {
      type: CF.type || '', branch: CF.branch || '공통',
      name: String(d.name || ''), jumin: n(d.jumin), phone: String(d.phone || ''),
      address: String(d.address || ''), start: d.start || '', end: d.end || '',
      voucher: String(pf.voucher || ''), days: n(pf.days), worker: String(pf.worker || ''),
      workerPhone: String(pf.workerPhone || ''), worker2: String(pf.worker2 || ''),
      total: n(pf.total), gov: n(pf.gov), self: n(pf.self), add: n(pf.add),
      addMemo: String(pf.addMemo || ''), txn: String(pf.txn || '')
    };
  }

  function payload() {
    var p = payloadCore();
    try { if (p) p.sheet = sheetVals(); } catch (e) { }
    return p;
  }

  /* v66: '이 칸만 다르게' 적은 값과 서명일(작성일)을 prefill 에 함께 실어 보냅니다.
     서버는 이 값을 그대로 보관하고, 수신자 화면·완료 PDF 가 app.js valOf 로 읽어 찍습니다. */
  function prefillOv(base) {
    var out = base || {}, pf = CF.data.prefill || {};
    Object.keys(pf).forEach(function (k) {
      if (k.indexOf('ov_') === 0 && String(pf[k] == null ? '' : pf[k]).trim()) out[k] = pf[k];
    });
    if (dateOk(CF.data.wdate) && cfForm(CF.type) !== 'close') out.wdate = CF.data.wdate;
    return out;
  }

  function payloadCore() {
    var d = CF.data, form = cfForm(CF.type), pf = d.prefill || {};
    var mail = (q('#cf_mail') && q('#cf_mail').value || '').trim();
    if (form === 'sanmo') {
      return {
        action: 'create', sid: window.SID, type: CF.type, branch: sanmoBranch(),
        mail: mail, name: d.name, birth: d.birth, phone: d.phone, address: d.address,
        start: d.start, end: d.end, memo: '',
        prefill: prefillOv({
          jisa: sanmoBranch(), birth: d.birth,
          days: digits(pf.days), total: pf.total || '', gov: pf.gov || '', self: pf.self || '',
          add: pf.add || '', addMemo: pf.addMemo || '',
          worker: pf.worker || '', workerPhone: pf.workerPhone || '',
          worker2: pf.worker2 || '', workerPhone2: pf.workerPhone2 || '',
          txn: pf.txn || (window.txnAuto ? window.txnAuto(d.start) : '')
        }),
      };
    }
    if (form === 'close') {
      return {
        action: 'create', sid: window.SID, type: CF.type, mail: mail,
        name: d.name, phone: d.phone, start: d.start, end: d.end, memo: '',
        prefill: prefillOv({
          user: pf.user || d.name, phone: pf.phone || d.phone, worker: pf.worker || '',
          voucher: pf.voucher || '', term: pf.term || '',
          endY: pf.endY || '', endM: pf.endM || '', endD: pf.endD || '',
          applyY: pf.applyY || '', applyM: pf.applyM || '', applyD: pf.applyD || '',
          startDate: d.start, endDate: d.end,
          beforePeriod: pf.beforePeriod || '', beforeWorker: pf.beforeWorker || '',
          afterPeriod: pf.afterPeriod || '', afterWorker: pf.afterWorker || ''
        })
      };
    }
    if (form === 'custom' && CF.tplId) {
      var pf2 = {};
      Array.prototype.forEach.call(document.querySelectorAll('.cf-var'), function (inp) {
        var v = String(inp.value || '').trim();
        if (v) pf2[inp.getAttribute('data-var')] = v;
      });
      return { action: 'create', sid: window.SID, templateId: CF.tplId, type: CF.type, branch: '공통', mail: mail,
        name: d.name, phone: d.phone, start: d.start, end: d.end, prefill: prefillOv(pf2) };
    }
    return {
      action: 'create', sid: window.SID, type: CF.type, mail: mail,
      branch: form === 'sejong' ? '세종' : cfBranch(CF.type),
      name: d.name, jumin: d.jumin, phone: d.phone, address: d.address,
      start: d.start, end: d.end, memo: '',
      prefill: prefillOv(form === 'sejong' ? { jisa: '세종' } : {})
    };
  }

  function create() {
    var miss = checkAll();
    if (miss.length) {
      if (window.toast) toast('아직 비어 있습니다: ' + miss.join(', '));
      var s = sheet('<h3>아직 채울 것이 있습니다</h3>' +
        '<div class="sub">서류 위에서 눌러 채우거나, 아래 목록을 보고 고쳐 주세요.</div>' +
        '<div style="font-size:14px;line-height:1.9">' + miss.map(function (m) { return '· ' + esc_(m); }).join('<br>') + '</div>' +
        '<div class="row2"><button class="btn" id="cf_ok2">알겠습니다</button></div>');
      s.querySelector('#cf_ok2').onclick = function () { s.remove(); };
      return;
    }
    var p = payload();
    var btn = q('#cf_make');
    btn.disabled = true; btn.textContent = '만드는 중…';
    window.api(p).then(function (r) {
      btn.disabled = false; btn.textContent = '링크 만들기';
      if (!r || !r.ok) { if (window.toast) toast('실패: ' + ((r && r.error) || '오류')); return; }
      var item = {
        token: r.token, type: CF.type, branch: p.branch || '', name: CF.data.name, phone: CF.data.phone,
        start: CF.data.start, end: CF.data.end, mail: p.mail || '', prefill: p.prefill || {}
      };
      if (CF.filled && CF.type === '산모계약서') { try { var sq = window.txnSeqBase(); sq[CF.data.start] = (sq[CF.data.start] || 0) + 1; } catch (e) { } }
      var res = q('#c_result');
      if (res) { res.className = 'on'; }
      window.showCreated(item, '');
      var btn2 = q('#cf_make');
      if (btn2) { btn2.textContent = '새 문서 만들기'; btn2.onclick = function () { CF = newCF(CF.type); renderCreate(); }; }
      var bb = q('#cf_pv');
      if (bb) bb.onclick = preview;
      if (res) setTimeout(function () { res.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60);
    }).catch(function () {
      btn.disabled = false; btn.textContent = '링크 만들기';
      if (window.toast) toast('네트워크 오류');
    });
  }

  window.renderCreate = renderCreate;
})();
