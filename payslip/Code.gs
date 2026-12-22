/**
 * 가온누리 급여명세서 API (v2.4.0 · 2026-12-22 · 탄야깐) — v2.4.0: `(소급)` 은 카드를 늦게 찍었을 뿐 실제 근무라
 *    **급여 일수에 포함**합니다(예찬 님 확정 2026-12-22: "소급은 카드를 늦게 찍었을 뿐 급여는 정상적으로 나가는거야").
 *    `(카드)`·`(실근무X)`·`(실근무없음)`·`(실근무미포함)`·`(급여제외)` 는 지금처럼 **급여 일수에서 뺍니다**.
 *  - v2.3.0: `[N월근무표]`를 실근무(급여) 기준으로 보고,
 *    산모 이름 뒤 `(카드)`·`(실근무X)`·`(실근무없음)`·`(실근무미포함)`·`(급여제외)` 가 붙은 칸은 **급여 일수에서 뺍니다**(예찬 님 확정 2026-12-11, 슬랙 스레드 1796976014.654469).
 *    뺀 날은 `excluded`/`cardByMother` 로 참고만 돌려줍니다(바우처 카드체크 확인용).
 *  - v2.2.4: 이름 자료(people) 로딩 속도. 응답이 100KB를 넘어 캐시가 한 번도 저장되지 않던 것을 gzip+분할 저장으로 고치고, tz_()가 날짜 칸마다 시트를 다시 열던 것을 실행 1회로 줄였습니다.
 *  - v2.2.1: 전자계약 작성 화면의 '로그인만 하면 자료 자동 연결' — esign 관리자 토큰(esign)으로도 people 을 엽니다.
 *      · 재등록 줄 '동일' 이어받기, 잘못 적힌 주민번호 칸 무시, 관리사 이름 정리(곽서영(카드) → 곽서영),
 *        급여및매출현황 총매출(일반 건 금액)·산모추가부담금(부가서비스), 공휴일 목록을 함께 돌려줍니다.
 *  - v2.2.0: 전자계약(esign) 작성 화면이 쓰는 `people` — 이름으로 산모·관리사 인적사항과
 *      바우처 가격(2026바우처가격)을 한 번에 받아 갑니다(로그인 필요, 10분 캐시).
 *  - v2.1.0 (예찬 님 지시 21:24): 만근수당은 **그 달 전체 근무일수 합**으로, 기본급·차비는 **산모 기준(이월 포함)** 으로 나눠 계산합니다.
 *      · `prefill` 이 산모별 `당월 일수 + 전월 일수`를 함께 돌려주고, `monthly` 가 그 달 총 근무일수를 알려 줍니다(오늘앱 단일 산모 진입용).
 *      · 이월은 직전 1~2개월 근무표에서 같은 산모의 근무일을 그 산모의 사례 기간(관리현황 시작~종료) 안에서만 더합니다.
 *  - 급여명세서 웹앱(https://inuricompany-sudo.github.io/gaonnuri-today/payslip/)의 서버입니다.
 *  - v1(탄야깐, 2026-12-08)의 로그인·이력 기능을 그대로 두고, 시트를 보고 자동 작성하는 기능을 더했습니다.
 *      · 근무표(`{M}월근무표`, 탄야깐 협업 파일)에서 관리사별 근무일수·산모를 읽습니다.
 *      · 관리현황(가온누리관리시트(메인))에서 산모의 지역·기간을 읽어 교통비 구분(시/읍/면)을 붙입니다.
 *      · 일당·만근수당·연차수당·교통비 단가는 이 스프레드시트의 `설정`·`급여설정`·`교통비단가` 탭에서 읽습니다.
 *  - 이력 저장은 v1과 같은 `급여명세서_이력` 탭(24열)에 그대로 쌓입니다.
 *  - 비밀번호는 평문이 아니라 SHA-256 값만 둡니다. 로그인하면 30일짜리 서명 토큰을 돌려줍니다.
 */
var SHEET_ID = '1KIsVvsgzZJjvQIdK_kzv8mP-Ll-6ijGI_e9m-vRYD5A';   // 가온누리 급여명세서
var WORK_SS = '1b-sqwi56j6zYC_ACx94xZA0Qdh7W2T4vMoZKV1P8ZNg';   // 탄야깐 협업 파일 (근무표)
var MGMT_SS = '1MSFPi40mFhl_uoE0b-yub7kytDv6Big6sE0VBHwDAg8';   // 가온누리관리시트(메인) (관리현황)
var BOOK_SS = '1AqJo6-cmQG3ctkswGq2I_OtxsyU0xmhWFTBHdDwOzKc';   // 탄야깐 산모관리
var ESIGN_API = 'https://script.google.com/macros/s/AKfycbxNkgjaS8ERq4ZYywNroxxsROdofkLe6HEzxQDRnFSraBJGu0yKoXAEE5zc0ZpcI5G8/exec';   // 가온누리 전자서명(esign) API (산모예약현황)
var TZ = 'Asia/Seoul';
var VER = '2.4.0';

var TAB_H = '급여명세서_이력';
var TAB_A = '관리사';
var TAB_S = '설정';
var TAB_W = '급여설정';
var TAB_T = '교통비단가';

var H = ['발급ID', '성명', '귀속월', '근무시작', '근무종료', '총근로시간',
  '기본급', '만근수당', '차비지원', '연차수당', '부가서비스', '지급합계',
  '국민연금', '건강보험', '요양', '고용', '소득세', '공제합계', '실수령액',
  '비고', '데이터(JSON)', '작성자', '생성시각', '수정시각'];
var C = { id: 0, name: 1, month: 2, from: 3, to: 4, hours: 5,
  base: 6, full: 7, trans: 8, annual: 9, extra: 10, pay: 11,
  pension: 12, health: 13, care: 14, employ: 15, tax: 16, ded: 17, net: 18,
  note: 19, data: 20, by: 21, created: 22, updated: 23 };

var PASS_SHA = {
  general: PropertiesService.getScriptProperties().getProperty('PS_GENERAL_SHA') || '',
  admin: PropertiesService.getScriptProperties().getProperty('PS_ADMIN_SHA') || ''
};
var SECRET = PropertiesService.getScriptProperties().getProperty('PS_SECRET') || '';

/* 기본값 — `설정` 탭이 비어 있을 때 쓰는 값 (예찬 님 지시: 일당 11만원, 만근 20일 이상 5만원) */
var DEF = {
  '일당': 110000,
  '만근기준일수': 20,
  '만근수당': 50000,
  '교통비기본': 5000,
  '소득세율': 0.033
};

/* 근무표 칸에 산모 이름 대신 들어갈 수 있는 표시 — 근무일수로 세지 않습니다. */
var NOT_MOTHER = ['휴', '휴무', '휴가', '연차', '반차', '병가', '결근', 'x', 'X', '-', '–', 'o', 'O', '0'];

/* 근무표 칸에서 **급여 일수에서 빼는** 표기 — 산모 이름 뒤 괄호 안에 들어갑니다.
 *   선지혜(카드) · 선지혜(실근무X) → 바우처 카드체크만 한 날(실제 출근 아님)이라 급여에서 뺍니다.
 *   선지혜(소급) 은 카드를 늦게 찍었을 뿐 실제 근무라 **급여 일수에 포함**합니다(2026-12-22 예찬 님 확정) — 뺄 표기에서 뺐습니다.
 *   소문자로 비교합니다. */
var EXCLUDE_TAGS = ['카드', '실근무x', '실근무없음', '실근무미포함', '급여제외'];

/* 이월(산모 기준 급여)을 거슬러 볼 달 수 — 직전 1~2개월 근무표까지 합칩니다. */
var CARRY_MONTHS = 2;

/* ------------------------------ 입구 ------------------------------ */
function doGet(e) {
  return out_({ ok: true, service: 'gaonnuri-payslip', version: VER, time: now_() });
}

function doPost(e) {
  var res;
  try {
    var raw = (e && e.postData && e.postData.contents) || '{}';
    res = route_(JSON.parse(raw) || {});
  } catch (err) {
    res = { ok: false, error: 'server_error', message: String(err) };
  }
  return out_(res);
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function route_(r) {
  var a = String(r.action || ''); if (!SECRET && a !== 'meta') return { ok: false, error: 'not_configured' };
  if (a === 'login') return login_(r.password);
  if (a === 'meta') return { ok: true, version: VER, time: now_() };

  var role = sessionRole_(r.session);
  /* v2.2.1: 전자서명 앱에 관리자로 로그인한 토큰이면 따로 연결하지 않아도 자료를 봅니다.
     (esign 화면에서 이미 계약서·개인정보를 볼 수 있는 사람이라 권한이 늘지 않습니다) */
  if (!role && (a === 'people') && (r.esign || r.esig)) role = esignRole_(r.esign || r.esig);
  if (!role) return { ok: false, error: 'need_login' };

  if (a === 'admins') return { ok: true, admins: admins_(!!r.refresh) };
  if (a === 'rules') return { ok: true, rules: rules_() };
  if (a === 'mothers') return { ok: true, mothers: mothers_() };
  if (a === 'people') return people_(!!r.refresh);
  if (a === 'prefill') return prefill_(r);
  if (a === 'monthly') return monthly_(r);
  if (a === 'history.list') return list_(r);
  if (a === 'history.get') return get_(r.id);
  if (a === 'history.save') return save_(r.id, r.data || {}, role);
  if (a === 'history.delete') return remove_(r.id);
  if (a === 'setup') return setup_(role);
  return { ok: false, error: 'unknown_action', action: a };
}

/* ------------------------------ 도우미 ------------------------------ */
function ss_() { return SpreadsheetApp.openById(SHEET_ID); }
var TZ_MEMO = ''; function tz_() { if (TZ_MEMO) return TZ_MEMO; try { TZ_MEMO = ss_().getSpreadsheetTimeZone() || TZ; } catch (e) { TZ_MEMO = TZ; } return TZ_MEMO; }
function now_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm:ss'); }

function sh_(name, header) {
  var book = ss_(), sh = book.getSheetByName(name);
  if (!sh) {
    sh = book.insertSheet(name);
    if (header) sh.appendRow(header);
    sh.setFrozenRows(1);
  }
  if (name === TAB_H) {
    try {
      // 날짜·월·시각 칸이 시트에서 임의로 날짜 값으로 바뀌지 않도록 글자 서식을 미리 박아 둡니다.
      sh.getRange('A:A').setNumberFormat('@');
      sh.getRange('C:E').setNumberFormat('@');
      sh.getRange('W:X').setNumberFormat('@');
    } catch (e) {}
  }
  return sh;
}

function num_(v) {
  if (v === null || v === undefined || v === '') return 0;
  var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
  return isFinite(n) ? Math.round(n) : 0;
}
function str_(v) { return String(v === null || v === undefined ? '' : v).trim(); }
function stamp_(v, fmt) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), fmt || 'yyyy-MM-dd HH:mm:ss');
  return str_(v);
}
function pad2_(n) { return (n < 10 ? '0' : '') + n; }

function sha_(s) {
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8), o = '';
  for (var i = 0; i < d.length; i++) { var b = (d[i] < 0 ? d[i] + 256 : d[i]).toString(16); o += b.length === 1 ? '0' + b : b; }
  return o;
}
function hmac_(s) {
  var d = Utilities.computeHmacSha256Signature(String(s), SECRET), o = '';
  for (var i = 0; i < d.length; i++) { var b = (d[i] < 0 ? d[i] + 256 : d[i]).toString(16); o += b.length === 1 ? '0' + b : b; }
  return o;
}
function makeSession_(role) {
  var exp = Date.now() + 30 * 24 * 3600 * 1000;
  var body = role + '.' + exp;
  return body + '.' + hmac_(body);
}
function sessionRole_(tok) {
  var p = String(tok || '').split('.');
  if (p.length !== 3) return '';
  if (hmac_(p[0] + '.' + p[1]) !== p[2]) return '';
  if (Number(p[1]) < Date.now()) return '';
  return (p[0] === 'admin' || p[0] === 'general') ? p[0] : '';
}

/* 전자서명(esign) 관리자 로그인 토큰 확인 — 그 API 의 list 를 토큰으로 한 번 불러 권한을 봅니다.
   같은 토큰은 30분 동안 기억해 매 요청마다 부르지 않습니다. */
function esignRole_(tok) {
  var t = String(tok || '');
  if (t.length < 8) return '';
  var c = CacheService.getScriptCache(), ck = 'es_auth_' + sha_(t).slice(0, 24);
  var hit = c.get(ck);
  if (hit) return hit;
  var txt = '';
  try {
    /* Apps Script 웹앱은 POST 에 302 로 답하고 결과는 그 주소를 GET 해야 옵니다 */
    var res = UrlFetchApp.fetch(ESIGN_API, {
      method: 'post', contentType: 'text/plain', muteHttpExceptions: true, followRedirects: true,
      payload: JSON.stringify({ action: 'list', sid: t })
    });
    var code = res.getResponseCode();
    txt = res.getContentText() || '';
    if (code >= 300 && code < 400) {
      var hd = res.getHeaders() || {}, loc = hd['Location'] || hd['location'];
      if (loc) {
        var r2 = UrlFetchApp.fetch(loc, { method: 'get', muteHttpExceptions: true, followRedirects: true });
        txt = r2.getContentText() || '';
      }
    }
  } catch (e) {
    try {
      var r3 = UrlFetchApp.fetch(ESIGN_API, {
        method: 'post', contentType: 'text/plain', muteHttpExceptions: true, followRedirects: true,
        payload: JSON.stringify({ action: 'list', sid: t })
      });
      txt = r3.getContentText() || '';
    } catch (e2) { txt = ''; }
  }
  if (!txt) return '';
  try {
    var d = JSON.parse(txt);
    if (d && d.ok) {
      var rl = String(d.role || 'admin');        /* list 가 role 을 주면 그 값, 없으면 통과한 토큰으로 뭅니다 */
      if (rl === 'admin' || rl === 'general') { try { c.put(ck, rl, 1800); } catch (e3) {} return rl; }
    }
  } catch (e4) {}
  return '';
}

function login_(pw) {
  var p = String(pw == null ? '' : pw);
  if (!p) return { ok: false, error: 'password_required' };
  var c = CacheService.getScriptCache();
  var until = Number(c.get('ps_locked') || 0);
  if (until > Date.now()) return { ok: false, error: 'locked', until: until };
  var h = sha_(p);
  var role = h === PASS_SHA.admin ? 'admin' : (h === PASS_SHA.general ? 'general' : '');
  if (!role) {
    var f = Number(c.get('ps_fail') || 0) + 1;
    if (f >= 5) {
      c.put('ps_locked', String(Date.now() + 600000), 600);
      c.remove('ps_fail');
      return { ok: false, error: 'locked', until: Date.now() + 600000 };
    }
    c.put('ps_fail', String(f), 600);
    return { ok: false, error: 'bad_password', left: 5 - f };
  }
  c.remove('ps_fail');
  return { ok: true, session: makeSession_(role), role: role, exp: Date.now() + 30 * 24 * 3600 * 1000 };
}

/* ------------------------------ 관리사 ------------------------------ */
function admins_(refresh) {
  var c = CacheService.getScriptCache();
  if (!refresh) {
    var hit = c.get('ps_admins');
    if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  }
  var sh = sh_(TAB_A, ['이름', '연락처', '등록연도', '갱신시각']);
  var last = sh.getLastRow();
  var rows = last > 1 ? sh.getRange(2, 1, last - 1, 3).getValues() : [];
  var out = [], seen = {};
  for (var i = 0; i < rows.length; i++) {
    var n = str_(rows[i][0]);
    if (!n || seen[n]) continue;
    seen[n] = 1;
    out.push({ n: n, p: str_(rows[i][1]), y: str_(rows[i][2]) });
  }
  out.sort(function (a, b) { return a.n.localeCompare(b.n, 'ko'); });
  try { c.put('ps_admins', JSON.stringify(out), 1800); } catch (e) {}
  return out;
}

/* ------------------------------ 설정 탭 ------------------------------ */
function settings_() {
  var c = CacheService.getScriptCache();
  var hit = c.get('ps_set');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var o = {}, k;
  for (k in DEF) o[k] = DEF[k];
  var sh = ss_().getSheetByName(TAB_S);
  if (sh && sh.getLastRow() > 1) {
    var v = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues();
    for (var i = 0; i < v.length; i++) {
      var key = str_(v[i][0]);
      if (!key) continue;
      var raw = v[i][1];
      if (raw === '' || raw === null) continue;
      o[key] = (typeof raw === 'number') ? raw : (isFinite(Number(String(raw).replace(/[^0-9.\-]/g, ''))) ? Number(String(raw).replace(/[^0-9.\-]/g, '')) : str_(raw));
    }
  }
  try { c.put('ps_set', JSON.stringify(o), 600); } catch (e) {}
  return o;
}

/* 관리사별 급여 설정: 성명 | 일당 | 연차수당 | 차비단가 | 메모 */
function wagePrefs_(name) {
  var c = CacheService.getScriptCache();
  var all = null;
  var hit = c.get('ps_wage');
  if (hit) { try { all = JSON.parse(hit); } catch (e) {} }
  if (!all) {
    all = {};
    var sh = ss_().getSheetByName(TAB_W);
    if (sh && sh.getLastRow() > 1) {
      var v = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues();
      for (var i = 0; i < v.length; i++) {
        var n = str_(v[i][0]);
        if (!n) continue;
        all[n] = { name: n, daily: num_(v[i][1]), annual: num_(v[i][2]), trans: num_(v[i][3]), memo: str_(v[i][4]) };
      }
    }
    try { c.put('ps_wage', JSON.stringify(all), 600); } catch (e) {}
  }
  return all[str_(name)] || null;
}

/* 교통비 단가표: 관리사지역 | 산모지역 | 1일금액 | 비고 (지역 칸이 비면 '모두') */
function transTable_() {
  var c = CacheService.getScriptCache();
  var hit = c.get('ps_trans');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var list = [];
  var sh = ss_().getSheetByName(TAB_T);
  if (sh && sh.getLastRow() > 1) {
    var v = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
    for (var i = 0; i < v.length; i++) {
      var from = str_(v[i][0]), to = str_(v[i][1]);
      if (!from && !to) continue;
      list.push({ from: from, to: to, amount: num_(v[i][2]), memo: str_(v[i][3]) });
    }
  }
  try { c.put('ps_trans', JSON.stringify(list), 600); } catch (e) {}
  return list;
}

function transRate_(careRegion, motherRegion) {
  var list = transTable_();
  var cr = str_(careRegion), mr = str_(motherRegion);
  var best = null, bestScore = -1;
  for (var i = 0; i < list.length; i++) {
    var it = list[i];
    var f = it.from, t = it.to;
    var fOk = (!f || f === '모두' || f === '*' || cr.indexOf(f) >= 0 || f.indexOf(cr) >= 0);
    var tOk = (!t || t === '모두' || t === '*' || mr.indexOf(t) >= 0 || t.indexOf(mr) >= 0);
    if (!fOk || !tOk) continue;
    var score = (f ? 1 : 0) + (t ? 2 : 0);
    if (score > bestScore) { bestScore = score; best = it; }
  }
  if (best) return { amount: best.amount, memo: best.memo, matched: true };
  var set = settings_();
  return { amount: Number(set['교통비기본'] || DEF['교통비기본']), memo: '', matched: false };
}

/* 지역 이름 → 시내(동)/읍/면/타지역 구분 (교통비 표시용) */
var REGION_MAP = {
  '논산': '논산시내', '취암': '논산시내', '부창': '논산시내', '화지': '논산시내', '내동': '논산시내',
  '강경': '논산 읍', '연무': '논산 읍', '연무대': '논산 읍',
  '양촌': '논산 면', '연산': '논산 면', '부적': '논산 면', '벌곡': '논산 면', '가야곡': '논산 면',
  '성동': '논산 면', '광석': '논산 면', '노성': '논산 면', '상월': '논산 면', '은진': '논산 면', '채운': '논산 면',
  '계룡': '계룡시', '엄사': '계룡시', '두마': '계룡시',
  '대전': '대전', '서구': '대전', '유성': '대전', '중구': '대전',
  '세종': '세종', '부여': '부여군', '공주': '공주시', '강경읍': '논산 읍'
};
function regionClass_(r) {
  var s = str_(r);
  if (!s) return '';
  for (var k in REGION_MAP) { if (s.indexOf(k) >= 0) return REGION_MAP[k]; }
  return s;
}

/* ------------------------------ 근무표·관리현황 읽기 ------------------------------ */
function workSheet_(month) {
  var m = Number(String(month || '').slice(5, 7));
  if (!(m >= 1 && m <= 12)) m = Number(Utilities.formatDate(new Date(), tz_(), 'M'));
  var book = SpreadsheetApp.openById(WORK_SS);
  return { book: book, sheet: book.getSheetByName(m + '월근무표'), month: m };
}

/* 관리현황: 엄마 이름 → [{지역, 시작, 종료, 상태, 관리사}] */
function mgmtMap_() {
  var c = CacheService.getScriptCache();
  var hit = c.get('ps_mgmt');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var out = {};
  try {
    var book = SpreadsheetApp.openById(MGMT_SS);
    var sh = book.getSheetByName('관리현황');
    if (!sh) return out;
    var last = sh.getLastRow();
    if (last < 6) return out;
    var v = sh.getRange(6, 2, last - 5, 14).getValues(); // B..O
    for (var i = 0; i < v.length; i++) {
      var name = str_(v[i][1]);
      if (!name) continue;
      var rec = {
        no: str_(v[i][0]), name: name, region: str_(v[i][2]), status: str_(v[i][3]),
        start: stamp_(v[i][4], 'yyyy-MM-dd'), end: stamp_(v[i][5], 'yyyy-MM-dd'),
        match: str_(v[i][13])
      };
      if (!out[name]) out[name] = [];
      out[name].push(rec);
    }
  } catch (e) {}
  try { c.put('ps_mgmt', JSON.stringify(out), 600); } catch (e) {}
  return out;
}

function pickMgmt_(list, y, m) {
  if (!list || !list.length) return null;
  var from = y + '-' + pad2_(m) + '-01';
  var to = y + '-' + pad2_(m) + '-31';
  var best = null, bestScore = -1;
  for (var i = 0; i < list.length; i++) {
    var r = list[i], score = 0;
    var s = r.start || '', e = r.end || '';
    if ((!e || e >= from) && (!s || s <= to)) score += 4;         // 이 달과 겹침
    if (r.status === '진행중') score += 3;
    else if (r.status === '완료') score += 1;
    if (score > bestScore) { bestScore = score; best = r; }
  }
  return best;
}

/* 근무표 한 칸을 '산모 이름 + 급여 제외 표기'로 나눕니다.
 *   · 선지혜(카드) · 선지혜(실근무X) → 이름은 선지혜, excluded=true(급여 일수에서 뺍니다).
 *   · 선지혜(소급) → 카드를 늦게 찍었을 뿐 실제 근무 — 이름은 선지혜, excluded=false(급여 일수에 셉니다, 2026-12-22 예찬 님 확정).
 *   · 한 칸에 둘을 적은 경우(`김자운/선지혜(소급)`)는 / · , + 줄바꿈으로 나눕니다(괄호 안은 나누지 않음).
 *   · 괄호 안이 다른 메모(`김옥자(오전)`)면 이름만 쓰고 세어 줍니다. */
function parseCell_(raw) {
  var s = str_(raw).replace(/（/g, '(').replace(/）/g, ')').replace(/［/g, '[').replace(/］/g, ']');
  if (!s) return [];
  var parts = [], buf = '', depth = 0, i, ch;
  for (i = 0; i < s.length; i++) {
    ch = s.charAt(i);
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') { if (depth > 0) depth--; }
    if (depth === 0 && /[\/·,＋+\n\r\t]/.test(ch)) { if (buf) parts.push(buf); buf = ''; continue; }
    buf += ch;
  }
  if (buf) parts.push(buf);
  var out = [];
  for (var p = 0; p < parts.length; p++) {
    var part = parts[p], tags = [], m;
    var re = /[\(\[\{]([^\)\]\}]*)[\)\]\}]/g;
    while ((m = re.exec(part)) !== null) tags.push(m[1]);
    var nm = part.replace(/[\(\[\{][^\)\]\}]*[\)\]\}]/g, '').replace(/[\s.]/g, '');
    if (!nm) continue;
    var excluded = false, tag = '';
    for (var t = 0; t < tags.length && !excluded; t++) {
      var g = String(tags[t]).toLowerCase().replace(/\s/g, '');
      for (var e = 0; e < EXCLUDE_TAGS.length; e++) {
        if (g.indexOf(EXCLUDE_TAGS[e]) >= 0) { excluded = true; tag = str_(tags[t]); break; }
      }
    }
    out.push({ name: nm, excluded: excluded, tag: tag, text: str_(part) });
  }
  return out;
}

/* 근무표에서 관리사 한 명의 이 달 근무를 뽑습니다. */
function schedule_(name, month) {
  var nameT = str_(name);
  var ws = workSheet_(month);
  var y = Number(String(month || '').slice(0, 4)) || Number(Utilities.formatDate(new Date(), tz_(), 'yyyy'));
  var m = ws.month;
  if (!ws.sheet) return { ok: false, error: 'no_schedule_sheet', sheet: m + '월근무표' };
  var sh = ws.sheet;

  /* 날짜 칸 위치: 1행에서 1~31 숫자를 찾고, 없으면 D(4)부터 31칸 */
  var head = sh.getRange(1, 1, 1, Math.min(sh.getLastColumn(), 40)).getValues()[0];
  var dayCols = [];  // {day, col}
  for (var c = 3; c < head.length; c++) {
    var hv = head[c];
    var d = 0;
    if (hv instanceof Date) d = hv.getDate();
    else { var mm = String(hv).replace(/[^0-9]/g, ''); d = mm ? Number(mm) : 0; }
    if (d >= 1 && d <= 31) dayCols.push({ day: d, col: c + 1 });
  }
  if (!dayCols.length) {
    for (var d2 = 1; d2 <= 31; d2++) dayCols.push({ day: d2, col: 3 + d2 });
  }

  var last = sh.getLastRow();
  if (last < 3) return { ok: false, error: 'no_schedule', sheet: sh.getName() };
  var firstCol = 1, lastCol = dayCols[dayCols.length - 1].col;
  var rows = sh.getRange(3, 1, last - 2, lastCol).getValues();
  var row = -1;
  for (var i = 0; i < rows.length; i++) {
    if (str_(rows[i][0]) === nameT) { row = i; break; }
  }
  if (row < 0) {
    for (var j = 0; j < rows.length; j++) {
      var n = str_(rows[j][0]);
      if (n && (n.indexOf(nameT) === 0 || nameT.indexOf(n) === 0) && Math.abs(n.length - nameT.length) <= 1) { row = j; break; }
    }
  }
  if (row < 0) return { ok: false, error: 'no_caregiver', sheet: sh.getName(), name: nameT };

  var careRegion = str_(rows[row][1]);
  var byMother = {}, datesByMother = {}, order = [], firstDay = 0, lastDay = 0;
  /* 급여 일수에서 뺀 칸(카드체크만·실근무X 등 — 소급은 포함) — 급여 계산에는 넣지 않고 참고로만 돌려줍니다. */
  var cardByMother = {}, cardDates = {}, excluded = [], cardDays = 0;
  for (var k = 0; k < dayCols.length; k++) {
    var cellRaw = str_(rows[row][dayCols[k].col - 1]);
    if (!cellRaw) continue;
    var day = dayCols[k].day;
    var items = parseCell_(cellRaw);
    for (var q = 0; q < items.length; q++) {
      var it = items[q], nm = it.name;
      if (!nm || NOT_MOTHER.indexOf(nm) >= 0) continue;
      if (it.excluded) {
        if (!cardByMother[nm]) { cardByMother[nm] = 0; cardDates[nm] = []; }
        cardByMother[nm]++;
        cardDates[nm].push(day);
        excluded.push({ mother: nm, day: day, tag: it.tag, cell: cellRaw });
        cardDays++;
        continue;
      }
      if (!byMother[nm]) { byMother[nm] = 0; datesByMother[nm] = []; order.push(nm); }
      byMother[nm]++;
      datesByMother[nm].push(day);
      if (!firstDay || day < firstDay) firstDay = day;
      if (day > lastDay) lastDay = day;
    }
  }
  return {
    ok: true, sheet: sh.getName(), month: m, year: y, careRegion: careRegion,
    byMother: byMother, datesByMother: datesByMother, order: order,
    cardByMother: cardByMother, cardDates: cardDates, excluded: excluded, cardDays: cardDays,
    firstDate: firstDay ? y + '-' + pad2_(m) + '-' + pad2_(firstDay) : '',
    lastDate: lastDay ? y + '-' + pad2_(m) + '-' + pad2_(lastDay) : '',
    total: Number(str_(rows[row][lastCol - 1]).replace(/[^0-9]/g, '')) || 0
  };
}

/* ------------------------------ 자동 작성 ------------------------------ */
/* 귀속월 문자열(`2026-12`)을 확인하고 맞춥니다. */
function monthYm_(month) {
  var s = str_(month);
  var y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7));
  if (y > 2000 && m >= 1 && m <= 12) return { y: y, m: m, ym: y + '-' + pad2_(m) };
  var now = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM');
  return { y: Number(now.slice(0, 4)), m: Number(now.slice(5, 7)), ym: now };
}

/* 직전 1~2개월 근무표를 **관리사 한 명당 한 번씩만** 읽어 둡니다. */
function prevSchedules_(name, month, monthsBack) {
  var mm = monthYm_(month), out = [];
  var n = monthsBack || CARRY_MONTHS;
  for (var b = 1; b <= n; b++) {
    var d = new Date(mm.y, mm.m - 1 - b, 1);
    var ym = d.getFullYear() + '-' + pad2_(d.getMonth() + 1);
    var sch = schedule_(name, ym);
    if (sch.ok && sch.datesByMother) out.push({ ym: ym, days: sch.datesByMother });
  }
  return out;
}

/* 그 산모의 사례 기간(관리현황 시작~종료) 안에서 직전 달 근무일수를 더합니다.
 *  - 사례 기록이 없으면 0 (엉뚤하게 더하지 않도록 관리현황에 없는 산모는 미포함).
 *  - 같은 이름의 다른 사례(끝난 건)는 기간 밖이라 걸러집니다. */
function carryDays_(prev, mom, rec) {
  if (!rec || !rec.start) return { days: 0, parts: [] };
  var parts = [], total = 0;
  for (var i = 0; i < prev.length; i++) {
    var ds = prev[i].days[mom];
    if (!ds || !ds.length) continue;
    var n = 0;
    for (var j = 0; j < ds.length; j++) {
      var day = prev[i].ym + '-' + pad2_(ds[j]);
      if (rec.start && day < rec.start) continue;
      if (rec.end && day > rec.end) continue;
      n++;
    }
    if (n) { parts.push({ month: prev[i].ym, days: n }); total += n; }
  }
  parts.sort(function (a, b) { return a.month < b.month ? -1 : 1; });   /* 오래된 달 먼저 */
  return { days: total, parts: parts };
}

/* 그 달 총 근무일수(산모 전부 합)와 만근 판정 — 오늘앱 단일 산모 진입에 씁니다. */
function monthly_(r) {
  var name = str_(r.name);
  if (!name) return { ok: false, error: 'name_required' };
  var mm = monthYm_(r.month);
  var set = settings_();
  var fullDay = Number(set['만근기준일수'] || DEF['만근기준일수']);
  var fullAmt = Number(set['만근수당'] || DEF['만근수당']);
  var sch = schedule_(name, mm.ym);
  if (!sch.ok) {
    return { ok: false, error: sch.error, sheet: sch.sheet || '', month: mm.ym, name: name };
  }
  var byMother = sch.byMother, total = 0;
  for (var k in byMother) total += Number(byMother[k]) || 0;
  return {
    ok: true, name: name, month: mm.ym, sheet: sch.sheet, careRegion: sch.careRegion,
    monthlyDays: total, byMother: byMother, order: sch.order,
    cardDays: sch.cardDays || 0, cardByMother: sch.cardByMother || {},
    fullDays: fullDay, fullAmount: fullAmt, full: total >= fullDay
  };
}

function prefill_(r) {
  var name = str_(r.name);
  var month = str_(r.month) || Utilities.formatDate(new Date(), tz_(), 'yyyy-MM');
  if (!name) return { ok: false, error: 'name_required' };
  var mm = monthYm_(month);
  var y = mm.y, m = mm.m, month = mm.ym;

  var set = settings_();
  var pref = wagePrefs_(name) || {};
  var daily = Number(pref.daily || set['일당'] || DEF['일당']);
  var fullDay = Number(set['만근기준일수'] || DEF['만근기준일수']);
  var fullAmt = Number(set['만근수당'] || DEF['만근수당']);
  var taxRate = Number(set['소득세율'] || DEF['소득세율']);

  var sch = schedule_(name, month);
  var mgmt = mgmtMap_();
  var rows = [], noteParts = [], unmatched = [];
  var days = 0;            /* 산모 기준 총 일수(이월 포함) */
  var daysMonth = 0;       /* 이 귀속월 안의 근무일수 — 만근 판정용 */
  var daysPrev = 0;        /* 이월로 더한 일수 */
  var trans = 0;
  var prev = [];

  if (sch.ok) {
    prev = prevSchedules_(name, month);
    for (var i = 0; i < sch.order.length; i++) {
      var mom = sch.order[i], cnt = sch.byMother[mom];
      var rec = pickMgmt_(mgmt[mom], y, m) || null;
      var mRegion = rec ? rec.region : '';
      var rate = transRate_(sch.careRegion, mRegion);
      var car = carryDays_(prev, mom, rec);
      var tot = cnt + car.days;
      var amount = tot * rate.amount;
      rows.push({
        mother: mom, days: tot, daysMonth: cnt, daysPrev: car.days, prev: car.parts,
        cardDays: (sch.cardByMother && sch.cardByMother[mom]) || 0,
        region: mRegion, regionClass: regionClass_(mRegion),
        careRegion: sch.careRegion, careClass: regionClass_(sch.careRegion),
        transRate: rate.amount, trans: amount, transMatched: !!rate.matched,
        start: rec ? rec.start : '', end: rec ? rec.end : ''
      });
      days += tot; daysMonth += cnt; daysPrev += car.days; trans += amount;
      noteParts.push(mom + '산모님 ' + tot + '일근무 ' + daily + '*' + tot +
        (rate.amount > 0 ? ' + 차비지원 ' + rate.amount + '*' + tot : ''));
      if (!rec) unmatched.push(mom);
    }
  }

  var base = days * daily;
  /* 만근수당은 산모가 달라져도 **그 달 총 근무일수**가 기준입니다(이월 일수는 빼고 셈). */
  var full = (daysMonth >= fullDay) ? fullAmt : 0;
  var annual = Number(pref.annual || 0);
  var extra = 0;
  var pay = base + full + trans + annual + extra;
  var tax = Math.round(pay * taxRate);
  var ded = tax;
  var from = (sch.ok && sch.firstDate) || (y + '-' + pad2_(m) + '-01');
  var to = (sch.ok && sch.lastDate) || (function (yy, mmm) { var d = new Date(yy, mmm, 0); return yy + '-' + pad2_(mmm) + '-' + pad2_(d.getDate()); })(y, m);

  return {
    ok: true, name: name, month: month,
    careRegion: sch.ok ? sch.careRegion : '', careClass: regionClass_(sch.ok ? sch.careRegion : ''),
    schedule: {
      ok: !!sch.ok, sheet: sch.sheet || '', error: sch.error || '',
      total: sch.ok ? daysMonth : 0, days: days, daysMonth: daysMonth, daysPrev: daysPrev,
      cardDays: sch.ok ? (sch.cardDays || 0) : 0
    },
    /* 급여에서 뺀 칸(카드·실근무X 등 — 소급은 급여 일수에 포함) — 화면에 '참고'로만 보여 줍니다. */
    excluded: {
      days: sch.ok ? (sch.cardDays || 0) : 0,
      byMother: sch.ok ? (sch.cardByMother || {}) : {},
      list: sch.ok ? (sch.excluded || []) : []
    },
    monthlyDays: daysMonth,
    monthly: {
      days: daysMonth, fullDays: fullDay, fullAmount: fullAmt, full: daysMonth >= fullDay,
      byMother: sch.ok ? sch.byMother : {}
    },
    carry: { months: CARRY_MONTHS, days: daysPrev },
    rules: {
      daily: daily, fullDays: fullDay, fullAmount: fullAmt, taxRate: taxRate,
      transDefault: Number(set['교통비기본'] || DEF['교통비기본']),
      annualPref: annual, wageMemo: pref.memo || ''
    },
    rows: rows, unmatched: unmatched,
    totals: { days: days, daysMonth: daysMonth, daysPrev: daysPrev,
      base: base, full: full, trans: trans, annual: annual, extra: extra, pay: pay, tax: tax, ded: ded, net: pay - ded },
    from: from, to: to,
    note: noteParts.join(' / ')
  };
}

/* 입력 도우미: 진행중·대기 산모 이름 목록 */
function mothers_() {
  var c = CacheService.getScriptCache();
  var hit = c.get('ps_mothers');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var map = mgmtMap_(), out = [];
  for (var n in map) {
    var list = map[n], keep = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].status === '진행중') { keep = list[i]; break; }
      if (list[i].status === '대기' && !keep) keep = list[i];
    }
    if (!keep) continue;
    out.push({ n: n, region: keep.region, status: keep.status, start: keep.start, end: keep.end });
  }
  out.sort(function (a, b) { return a.n.localeCompare(b.n, 'ko'); });
  try { c.put('ps_mothers', JSON.stringify(out), 600); } catch (e) {}
  return out;
}

function rules_() {
  var set = settings_();
  return {
    daily: Number(set['일당'] || DEF['일당']),
    fullDays: Number(set['만근기준일수'] || DEF['만근기준일수']),
    fullAmount: Number(set['만근수당'] || DEF['만근수당']),
    transDefault: Number(set['교통비기본'] || DEF['교통비기본']),
    taxRate: Number(set['소득세율'] || DEF['소득세율']),
    transTable: transTable_()
  };
}

/* 탭·기본값 만들기 (관리자용, 여러 번 실행해도 안전) */
function setup_(role) {
  var book = ss_(), made = [];
  if (!book.getSheetByName(TAB_S)) {
    var s = book.insertSheet(TAB_S);
    s.appendRow(['항목', '값', '설명']);
    s.appendRow(['일당', DEF['일당'], '하루 근무 일당(원)']);
    s.appendRow(['만근기준일수', DEF['만근기준일수'], '이 일수 이상이면 만근수당']);
    s.appendRow(['만근수당', DEF['만근수당'], '만근수당(원/월)']);
    s.appendRow(['교통비기본', DEF['교통비기본'], '교통비 단가표에 없는 조합에 쓰는 1일 차비(원)']);
    s.appendRow(['소득세율', DEF['소득세율'], '소득세 자동 계산 비율(3.3% = 0.033)']);
    s.getRange('A:A').setNumberFormat('@');
    made.push(TAB_S);
  }
  if (!book.getSheetByName(TAB_W)) {
    var w = book.insertSheet(TAB_W);
    w.appendRow(['성명', '일당', '연차수당', '차비단가', '메모']);
    made.push(TAB_W);
  }
  if (!book.getSheetByName(TAB_T)) {
    var t = book.insertSheet(TAB_T);
    t.appendRow(['관리사지역', '산모지역', '1일금액', '비고']);
    t.appendRow(['모두', '모두', DEF['교통비기본'], '기본값 — 시/읍/면·거리별 단가를 알면 아래에 줄을 더하세요']);
    t.getRange('A:B').setNumberFormat('@');
    made.push(TAB_T);
  }
  try { CacheService.getScriptCache().removeAll(['ps_set', 'ps_trans', 'ps_wage', 'ps_mgmt', 'ps_mothers']); } catch (e) {}
  return { ok: true, made: made, tabs: book.getSheets().map(function (x) { return x.getName(); }) };
}

/* ------------------------------ 이력 ------------------------------ */
function readAll_() {
  var sh = sh_(TAB_H, H);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, H.length).getValues(), out = [];
  for (var i = 0; i < v.length; i++) {
    if (!str_(v[i][C.id])) continue;
    out.push({ r: i + 2, v: v[i] });
  }
  return out;
}

function rowToItem_(v) {
  return {
    id: str_(v[C.id]), name: str_(v[C.name]),
    month: stamp_(v[C.month], 'yyyy-MM'),
    from: stamp_(v[C.from], 'yyyy-MM-dd'), to: stamp_(v[C.to], 'yyyy-MM-dd'),
    hours: str_(v[C.hours]),
    pay: num_(v[C.pay]), ded: num_(v[C.ded]), net: num_(v[C.net]),
    note: str_(v[C.note]), by: str_(v[C.by]),
    created: stamp_(v[C.created]), updated: stamp_(v[C.updated])
  };
}

function list_(r) {
  var q = str_(r.q).toLowerCase(), month = str_(r.month);
  var all = readAll_(), items = [];
  for (var i = all.length - 1; i >= 0; i--) {
    var it = rowToItem_(all[i].v);
    if (month && it.month !== month) continue;
    if (q && (it.name + ' ' + it.note + ' ' + it.month).toLowerCase().indexOf(q) < 0) continue;
    items.push(it);
  }
  var total = items.length;
  if (items.length > 400) items = items.slice(0, 400);
  return { ok: true, items: items, total: total };
}

function get_(id) {
  id = str_(id);
  var all = readAll_();
  for (var i = 0; i < all.length; i++) {
    if (str_(all[i].v[C.id]) === id) {
      var it = rowToItem_(all[i].v);
      var d = {};
      try { d = JSON.parse(str_(all[i].v[C.data]) || '{}'); } catch (e) { d = {}; }
      it.data = d;
      it.row = all[i].r;
      return { ok: true, item: it };
    }
  }
  return { ok: false, error: 'not_found', id: id };
}

function calc_(d) {
  var base = num_(d.base), full = num_(d.full), trans = num_(d.trans),
    annual = num_(d.annual), extra = num_(d.extra),
    pension = num_(d.pension), health = num_(d.health), care = num_(d.care),
    employ = num_(d.employ), tax = num_(d.tax);
  var pay = base + full + trans + annual + extra;
  var ded = pension + health + care + employ + tax;
  return { base: base, full: full, trans: trans, annual: annual, extra: extra,
    pension: pension, health: health, care: care, employ: employ, tax: tax,
    pay: pay, ded: ded, net: pay - ded };
}

function save_(id, d, role) {
  var name = str_(d.name);
  if (!name) return { ok: false, error: 'name_required' };
  var sh = sh_(TAB_H, H);
  var v = calc_(d);
  var month = str_(d.month);
  var idNow = str_(id);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var all = readAll_(), row = 0;
    if (idNow) {
      for (var i = 0; i < all.length; i++) if (str_(all[i].v[C.id]) === idNow) { row = all[i].r; break; }
      if (!row) return { ok: false, error: 'not_found', id: idNow };
    } else {
      var n = 0;
      for (var j = 0; j < all.length; j++) {
        var s = str_(all[j].v[C.id]);
        if (s.indexOf('PS-' + ym_() + '-') === 0) n = Math.max(n, num_(s.slice(-4)));
      }
      idNow = 'PS-' + ym_() + '-' + ('000' + (n + 1)).slice(-4);
    }
    var payload = {
      name: name, dept: str_(d.dept) || '가온누리', position: str_(d.position) || '산모신생아건강관리사',
      month: month, from: str_(d.from), to: str_(d.to), hours: str_(d.hours),
      base: v.base, full: v.full, trans: v.trans, annual: v.annual, extra: v.extra,
      pension: v.pension, health: v.health, care: v.care, employ: v.employ, tax: v.tax,
      taxAuto: !!d.taxAuto, taxBase: str_(d.taxBase) || 'total',
      note: str_(d.note), pay: v.pay, ded: v.ded, net: v.net,
      rows: d.rows || [], daily: num_(d.daily), days: num_(d.days) || 0
    };
    var created = row ? stamp_(findCreated_(all, row)) : '';
    if (!created) created = now_();
    var line = [idNow, name, month, payload.from, payload.to, payload.hours,
      v.base, v.full, v.trans, v.annual, v.extra, v.pay,
      v.pension, v.health, v.care, v.employ, v.tax, v.ded, v.net,
      payload.note, JSON.stringify(payload), role === 'admin' ? '관리자' : '일반', created, now_()];
    if (row) sh.getRange(row, 1, 1, H.length).setValues([line]);
    else sh.appendRow(line);
    return { ok: true, id: idNow, saved: row ? 'updated' : 'created', totals: v, row: row || sh.getLastRow() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function findCreated_(all, row) {
  for (var i = 0; i < all.length; i++) if (all[i].r === row) return all[i].v[C.created];
  return '';
}
function ym_() { return Utilities.formatDate(new Date(), tz_(), 'yyMMdd'); }

function remove_(id) {
  id = str_(id);
  if (!id) return { ok: false, error: 'id_required' };
  var sh = sh_(TAB_H, H);
  var all = readAll_();
  for (var i = 0; i < all.length; i++) {
    if (str_(all[i].v[C.id]) === id) {
      sh.getRange(all[i].r, 1, 1, H.length).clearContent();
      return { ok: true, id: id, deleted: true };
    }
  }
  return { ok: false, error: 'not_found', id: id };
}

/* ══════════════════════════════════════════════════════════════════
   전자계약 작성 도우미 (v2.2.0) — 이름 → 주민번호 선택 → 자동완성
   · 산모: 가온누리관리시트(메인) `산모정보`(이름·주민번호·연락처·지역·주소·진행여부)
           + `관리현황`(기간·바우처유형·일수·관리사) + 탄야깐 산모관리 `산모예약현황`
   · 관리사: 탄야깐 협업 파일 `관리사목록`(성명·전화번호·주민번호·주소)
   · 금액: 가온누리관리시트(메인) `2026바우처가격`(유형별 단축/표준/연장 가격·정부지원·본인부담)
   · 개인정보라 로그인(session) 없이는 돌려주지 않습니다.
   ══════════════════════════════════════════════════════════════════ */
function hd_(sh, r) {
  var v = sh.getRange(r, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0], m = {};
  for (var i = 0; i < v.length; i++) { var k = str_(v[i]).replace(/\s+/g, ''); if (k && m[k] == null) m[k] = i; }
  return m;
}
function cl_(row, i) { return (i == null || i < 0) ? '' : row[i]; }
function d10_(v) { var s = stamp_(v, 'yyyy-MM-dd'); return s ? s.slice(0, 10) : ''; }
/* 주민번호 → 생년월일 (7번째 자리 3·4·7·8 = 2000년대) */
function birthOf_(j) {
  var d = String(j || '').replace(/[^0-9]/g, '');
  if (d.length < 7) return '';
  var g = Number(d.charAt(6)), y = ((g === 3 || g === 4 || g === 7 || g === 8) ? 2000 : 1900) + Number(d.slice(0, 2));
  return y + '-' + d.slice(2, 4) + '-' + d.slice(4, 6);
}
/* 재등록 줄에 적힌 '동일'은 바로 위 같은 이름 줄의 값을 이어받습니다
   (예: 김자운 303행 `동일/동일/…` → 216행의 주민번호·연락처·주소) */
var SAME_MARK = { '동일': 1, '상동': 1, '같음': 1, '〃': 1, '同上': 1, '=': 1, '-': 1, '–': 1, '—': 1 };
function onlyNum_(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
function mergeRec_(t, s) {
  ['ph', 'ad', 'rg', 'due', 'b', 'st', 'start', 'end', 'days', 'worker', 'voucher', 'total', 'add'].forEach(function (k) {
    if (!t[k] && s[k]) t[k] = s[k];
  });
  if (!onlyNum_(t.j) && onlyNum_(s.j)) t.j = s.j;
  if ((!t.periods || !t.periods.length) && s.periods) t.periods = s.periods;
}
function pMothers_(out) {
  try {
    var sh = SpreadsheetApp.openById(MGMT_SS).getSheetByName('산모정보');
    if (!sh || sh.getLastRow() < 6) return;
    var h = hd_(sh, 5), v = sh.getRange(6, 1, sh.getLastRow() - 5, Math.max(sh.getLastColumn(), 12)).getValues();
    var prev = {}, keys = ['주민번호', '연락처', '지역', '주소', '출산예정일', '진행여부'];
    for (var i = 0; i < v.length; i++) {
      var r = v[i], n = str_(cl_(r, h['이름']));
      if (!n) continue;
      var rec = {}, pv = prev[n] || {};
      for (var ki = 0; ki < keys.length; ki++) {
        var k = keys[ki], raw = cl_(r, h[k]), sx = str_(raw);
        if (!sx || SAME_MARK[sx] === 1) raw = pv[k];      /* '동일'이면 위 줄 값을 씁니다 */
        rec[k] = raw;
      }
      prev[n] = rec;
      var j = onlyNum_(rec['주민번호']);
      if (j.length < 7) j = '';                            /* '일반연장'처럼 잘못 적힌 칸은 주민번호가 아닙니다 */
      out.push({ n: n, j: j, ph: str_(rec['연락처']), rg: str_(rec['지역']), ad: str_(rec['주소']),
        due: d10_(rec['출산예정일']), st: str_(rec['진행여부']) });
    }
  } catch (e) {}
}
function pMgmt_(by) {
  try {
    var sh = SpreadsheetApp.openById(MGMT_SS).getSheetByName('관리현황');
    if (!sh || sh.getLastRow() < 6) return;
    var v = sh.getRange(6, 2, sh.getLastRow() - 5, 17).getValues();    // B..R
    for (var i = 0; i < v.length; i++) {
      var r = v[i], n = str_(r[1]);
      if (!n) continue;
      (by[n] = by[n] || []).push({ no: str_(r[0]), st: str_(r[3]), region: str_(r[2]),
        start: d10_(r[4]), end: d10_(r[5]), voucher: str_(r[8]),
        days: String(num_(r[9]) || ''), worker: str_(r[13]) });
    }
  } catch (e) {}
}
function pBook_(by) {
  try {
    var sh = SpreadsheetApp.openById(BOOK_SS).getSheetByName('산모예약현황');
    if (!sh || sh.getLastRow() < 2) return;
    var h = hd_(sh, 1), v = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(sh.getLastColumn(), 15)).getValues();
    for (var i = 0; i < v.length; i++) {
      var r = v[i], n = str_(cl_(r, h['산모명']));
      if (!n) continue;
      (by[n] = by[n] || []).push({ st: str_(cl_(r, h['상태'])), region: str_(cl_(r, h['지역'])),
        start: d10_(cl_(r, h['시작일'])), end: d10_(cl_(r, h['종료예정'])),
        days: String(num_(cl_(r, h['일수'])) || ''), worker: str_(cl_(r, h['매칭관리사'])),
        phone: str_(cl_(r, h['연락처'])), jumin: str_(cl_(r, h['주민번호'])),
        address: str_(cl_(r, h['주소'])) });
    }
  } catch (e) {}
}
/* 급여및매출현황 — 바우처가격에 없는 '일반·일반20일' 같은 건의 총매출(총액)과 산모추가부담금(부가서비스)
   칸: B No · C 산모이름 · D 시작 · E 종료 · F 진행현황 · G 바우처유형 · H 기간 · I 총매출
        J 관리사 · K 급여액 · L 지사비 · M 산모추가부담금 · N 지사부담지원금 */
function pSales_() {
  var by = {};
  try {
    var sh = SpreadsheetApp.openById(MGMT_SS).getSheetByName('급여및매출현황');
    if (!sh || sh.getLastRow() < 6) return by;
    var v = sh.getRange(6, 2, sh.getLastRow() - 5, 13).getValues();
    for (var i = 0; i < v.length; i++) {
      var r = v[i], n = str_(r[1]);
      if (!n) continue;
      (by[n] = by[n] || []).push({ start: d10_(r[2]), end: d10_(r[3]),
        voucher: str_(r[5]), days: String(num_(r[6]) || ''),
        total: num_(r[7]), add: num_(r[11]) });
    }
  } catch (e) {}
  return by;
}
function salesFor_(rows, start) {
  if (!rows || !rows.length) return null;
  for (var i = 0; i < rows.length; i++) if (start && rows[i].start === start) return rows[i];
  return rows[0] || null;
}
/* 공휴일(탄야깐 산모관리 > 공휴일) — 주말·공휴일을 뺀 실제 서비스 일수를 셀 때 씁니다 */
function holidays_() {
  var out = [];
  try {
    var sh = SpreadsheetApp.openById(BOOK_SS).getSheetByName('공휴일');
    if (!sh || sh.getLastRow() < 2) return out;
    var v = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < v.length; i++) { var d = d10_(v[i][0]); if (d) out.push(d); }
  } catch (e) {}
  return out;
}
/* 관리현황 '관리사 매칭' 칸의 여러 표기에서 실제 관리사 이름만 골라냅니다
   · 곽서영(카드) → 곽서영 · 김옥자(4,5일휴무)김순희2 → 김옥자·김순희
   · 강현영지정(지정비X) → 강현영 · 서비스는(1) · 김옥자·문정선(희망) → 김옥자·문정선
   · 카드만/미확정/공주지사이관/나연카톡상담 처럼 사람이 아닌 메모는 버립니다 */
function workerNames_(v, names) {
  var s = String(v || '');
  s = s.replace(/\([^)]*\)/g, '·').replace(/\[[^\]]*\]/g, '·');
  var toks = s.split(/[·,\/\n\r\t]+/), out = [], seen = {};
  function push(n) { if (n && !seen[n]) { seen[n] = 1; out.push(n); } }
  for (var i = 0; i < toks.length; i++) {
    var raw = String(toks[i] || '');
    var t = raw.replace(/[0-9]+/g, '')
      .replace(/관리사님|관리사|님|지정|요청|대타|희망|가능|배정|카드만|카드|진행/g, '').replace(/\s+/g, '');
    if (!t) continue;
    if (/^(미정|미확정|서비스는|계약금없음|이중예약|남편분|공주지사이관|나연카톡상담|승수지인|일)$/.test(t)) continue;
    var exact = '', pref = [];
    for (var k = 0; k < names.length; k++) if (names[k] === t) { exact = names[k]; break; }
    if (exact) { push(exact); continue; }
    /* 관리사목록은 동명이인을 '김용미66·김용미73'처럼 출생연도로 구분합니다.
       매칭되는 사람이 여럿이면 이름만 적고 연락처는 비워 둡니다(엉뚱한 번호를 넣지 않게) */
    for (var k2 = 0; k2 < names.length; k2++) {
      if (names[k2].indexOf(t) === 0 || t.indexOf(names[k2]) === 0) pref.push(names[k2]);
    }
    if (pref.length) push(t);
    else if (!/\s/.test(raw) && /^[가-힣]{2,4}$/.test(t)) push(t);   /* 메모 문장에서 잘린 말은 이름이 아닙니다 */
  }
  return out;
}
/* 2026바우처가격: 유형(소득유형)별 [단축·표준·연장] 기간·가격·정부지원·본인부담 */
function pTypes_() {
  var out = [], seen = {};
  try {
    var book = SpreadsheetApp.openById(MGMT_SS), sh = book.getSheetByName('2026바우처가격');
    if (!sh) {
      var all = book.getSheets();
      for (var q = 0; q < all.length; q++) {
        if (all[q].getName().indexOf('바우처가격') >= 0) { sh = all[q]; break; }
      }
    }
    if (!sh || sh.getLastRow() < 6) return out;
    /* 칸: A(빈칸) B태아유형 C출산순위 D소득구간 E소득유형 F·G·H 단축·표준·연장 기간
           I·J·K 가격  L·M 단축 정부·본인  N·O 표준  P·Q 연장 */
    var v = sh.getRange(6, 1, sh.getLastRow() - 5, 17).getValues();
    var days = [0, 0, 0];      // 기간은 묶음 첫 줄에만 적혀 있어 아래로 이어 줍니다
    for (var i = 0; i < v.length; i++) {
      var r = v[i];
      if (num_(r[5])) days = [num_(r[5]), num_(r[6]), num_(r[7])];
      var code = str_(r[4]);
      if (!code) continue;
      var gp = [num_(r[11]), num_(r[13]), num_(r[15])];
      var sp = [num_(r[12]), num_(r[14]), num_(r[16])];
      var pp = [num_(r[8]), num_(r[9]), num_(r[10])];
      if (!(gp[0] + gp[1] + gp[2] + sp[0] + sp[1] + sp[2])) continue;
      if (seen[code]) continue;
      seen[code] = 1;
      var row = { code: code, days: days.slice(), price: [], gov: [], self: [] };
      for (var k = 0; k < 3; k++) {
        row.gov.push(gp[k] || 0);
        row.self.push(sp[k] || 0);
        row.price.push(pp[k] || (gp[k] + sp[k]));      // 서비스가격 = 정부지원 + 본인부담
      }
      out.push(row);
    }
  } catch (e) {}
  return out;
}
/* 관리사목록(탄야깐 협업 파일) — 성명·전화번호·주민번호·주소 */
function pWorkers_() {
  var out = [], seen = {};
  try {
    var sh = SpreadsheetApp.openById(WORK_SS).getSheetByName('관리사목록');
    if (!sh || sh.getLastRow() < 2) return out;
    var v = sh.getRange(2, 1, sh.getLastRow() - 1, 12).getValues();
    for (var i = 0; i < v.length; i++) {
      var n = str_(v[i][0]);
      if (!n || seen[n]) continue;
      seen[n] = 1;
      out.push({ n: n, ph: str_(v[i][8]), j: str_(v[i][9]), ad: str_(v[i][10]) });
    }
  } catch (e) {}
  return out;
}
function firstPhone_(v) {
  var m = String(v || '').replace(/\s+/g, ' ').match(/0\d{1,2}-?\d{3,4}-?\d{4}/);
  return m ? m[0] : str_(String(v || '').split('\n')[0]);
}
function cachePut_(key,obj,sec){var c=CacheService.getScriptCache(),raw=JSON.stringify(obj),n=Math.ceil(raw.length/25000),map={},i;try{if(n<=1){c.remove(key+'_n');c.remove(key+'_len');c.put(key,raw,sec);return true;}for(i=0;i<n;i++)map[key+'_'+i]=raw.substr(i*25000,25000);map[key+'_n']=String(n);map[key+'_len']=String(raw.length);c.putAll(map,sec);c.remove(key);return true;}catch(e){return false;}} function cacheGet_(key){var c=CacheService.getScriptCache(),raw='',i,j,p,got,ks,n,len;try{var h0=c.get(key);if(h0)raw=h0;else{n=Number(c.get(key+'_n')||0);if(!n)return null;ks=[];for(i=0;i<n;i++)ks.push(key+'_'+i);got=c.getAll(ks);for(j=0;j<n;j++){p=got[key+'_'+j];if(p==null)return null;raw+=p;}len=Number(c.get(key+'_len')||0);if(len&&raw.length!==len)return null;}return JSON.parse(raw);}catch(e){return null;}} function people_(refresh) { var tStart = Date.now();
  var c = CacheService.getScriptCache();
  if (!refresh) {
    var hit = cacheGet_('ps_people'); if (hit) { hit.cache = 'hit'; hit.ms = Date.now() - tStart; return hit; }
    if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  }
  var mothers = [], mgmt = {}, book = {}, workers = pWorkers_();
  var wnames = [], wphone = {};
  for (var wi = 0; wi < workers.length; wi++) {
    var w = workers[wi];
    if (w && w.n) { wnames.push(w.n); wphone[w.n] = w.ph || ''; }
  }
  pMothers_(mothers); pMgmt_(mgmt); pBook_(book);
  var sales = pSales_();

  var by = {}, order = [];
  function key(n, j, ph) {
    var jj = onlyNum_(j);
    return n + '|' + (jj || ('t' + onlyNum_(ph)));
  }
  function seed(n, j, ph) {
    var k = key(n, j, ph);
    if (!by[k]) {
      by[k] = { n: n, j: str_(j), ph: '', ad: '', rg: '', due: '', b: '', st: '',
        start: '', end: '', days: '', worker: '', voucher: '', total: '', add: '', periods: [] };
      order.push(k);
    }
    return by[k];
  }
  var i, k;
  for (i = 0; i < mothers.length; i++) {
    var m = mothers[i], r0 = seed(m.n, m.j, m.ph);
    if (!onlyNum_(r0.j) && onlyNum_(m.j)) r0.j = m.j;
    if (!r0.ph && m.ph) r0.ph = m.ph;
    if (!r0.ad && m.ad) r0.ad = m.ad;
    if (!r0.rg && m.rg) r0.rg = m.rg;
    if (!r0.due && m.due) r0.due = m.due;
    if (!r0.st && m.st) r0.st = m.st;
  }
  /* 같은 이름·같은 연락처인데 주민번호만 빠진 줄은 한 사람으로 합칩니다 */
  var jmap = {};
  for (k = 0; k < order.length; k++) {
    var a0 = by[order[k]];
    if (onlyNum_(a0.j) && onlyNum_(a0.ph)) jmap[a0.n + '|' + onlyNum_(a0.ph)] = a0;
  }
  for (k = 0; k < order.length; k++) {
    var b0 = by[order[k]];
    if (onlyNum_(b0.j)) continue;
    var t0 = jmap[b0.n + '|' + onlyNum_(b0.ph)];
    if (!t0 || t0 === b0) continue;
    mergeRec_(t0, b0); b0.gone = 1;
  }
  /* 예약현황: 같은 이름·같은 주민번호 줄에 채우고, 없으면 주민번호가 있는 줄 → 새 줄 */
  for (var nm in book) {
    var list = book[nm].slice().sort(function (a, b) { return String(b.start || '').localeCompare(String(a.start || '')); });
    var L = list[0], tgt = null, tgtJ = null, first = null;
    for (k = 0; k < order.length; k++) {
      var rr = by[order[k]];
      if (rr.gone || rr.n !== nm) continue;
      if (!first) first = rr;
      if (L.jumin && onlyNum_(rr.j) === onlyNum_(L.jumin)) { tgt = rr; break; }
      if (!tgtJ && onlyNum_(rr.j)) tgtJ = rr;
    }
    var r1 = tgt || tgtJ || first || seed(nm, L.jumin, L.phone);
    if (!r1.ph && L.phone) r1.ph = L.phone;
    if (!r1.ad && L.address) r1.ad = L.address;
    if (!r1.rg && L.region) r1.rg = L.region;
    if (L.jumin && !onlyNum_(r1.j)) r1.j = L.jumin;
    if (L.start) { r1.start = L.start; r1.end = L.end || ''; r1.days = L.days || ''; r1.worker = L.worker || ''; }
    if (!r1.st && L.st) r1.st = L.st;
  }
  /* 관리현황: 진행중 우선·최근 시작일 순 — 기간마다 그 기간 매출(총액·부가)을 붙입니다 */
  for (k = 0; k < order.length; k++) {
    var r2 = by[order[k]];
    if (r2.gone) continue;
    var rows = (mgmt[r2.n] || []).slice();
    if (!rows.length) continue;
    rows.sort(function (a, b) {
      var sa = a.st === '진행중' ? 2 : (a.st === '대기' ? 1 : 0), sb = b.st === '진행중' ? 2 : (b.st === '대기' ? 1 : 0);
      if (sa !== sb) return sb - sa;
      return String(b.start || '').localeCompare(String(a.start || ''));
    });
    var best = rows[0];
    r2.periods = rows.slice(0, 6);
    for (var pi = 0; pi < r2.periods.length; pi++) {
      var sr1 = salesFor_(sales[r2.n], r2.periods[pi].start);
      r2.periods[pi].tot = sr1 && sr1.total ? sr1.total : '';
      r2.periods[pi].add = sr1 && sr1.add ? sr1.add : '';
    }
    if (!r2.start && best.start) { r2.start = best.start; r2.end = best.end || ''; }
    if (!r2.worker && best.worker) r2.worker = best.worker;
    if (!r2.voucher && best.voucher) r2.voucher = best.voucher;
    if (!r2.days && best.days) r2.days = best.days;
    if (!r2.rg && best.region) r2.rg = best.region;
    if (!r2.st && best.st) r2.st = best.st;
    var sr0 = salesFor_(sales[r2.n], best.start);
    if (sr0) { if (sr0.total) r2.total = String(sr0.total); if (sr0.add) r2.add = String(sr0.add); }
  }
  var out = [];
  for (k = 0; k < order.length; k++) {
    var o = by[order[k]];
    if (o.gone || !o.n) continue;
    if (!o.b) o.b = birthOf_(o.j);
    o.j = str_(o.j);
    o.days = String(o.days || '').replace(/[^0-9]/g, '');
    o.ph = firstPhone_(o.ph);
    o.wn = workerNames_(o.worker, wnames);
    o.wp = [];
    for (var q = 0; q < o.wn.length; q++) {
      var ph0 = wphone[o.wn[q]] || '';
      if (!ph0) {
        var same = [];
        for (var q2 = 0; q2 < wnames.length; q2++) if (wnames[q2].indexOf(o.wn[q]) === 0) same.push(wnames[q2]);
        ph0 = same.length === 1 ? (wphone[same[0]] || '') : '';
      }
      o.wp.push(ph0);
    }
    o.w1 = o.wn[0] || ''; o.w2 = o.wn[1] || '';
    delete o.gone;
    out.push(o);
  }
  out.sort(function (a, b) { return a.n.localeCompare(b.n, 'ko'); });
  var res = { ok: true, at: now_(), count: out.length, mothers: out, workers: workers, types: pTypes_(), holidays: holidays_() };
  res.buildMs = Date.now() - tStart; res.cache = 'build'; res.ms = Date.now() - tStart; cachePut_('ps_people', res, 300);
  return res;
}
