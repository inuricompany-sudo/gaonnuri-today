/**
 * 가온누리 급여명세서 API (v2.1.0 · 2026-12-09 · 최선임)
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
var TZ = 'Asia/Seoul';
var VER = '2.1.0';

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
  general: '4bea892882c0214c3a38a228ee02ef7a608c5de15948e3fdb1b10bacb2498ed4',
  admin: '7272293d6a5a7bc2c377b28900d9d2473bdea20f2f272980f73cd58a86bb6952'
};
var SECRET = 'gaonnuri-payslip-2026-12-08-5c81b0e7a24f';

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
  var a = String(r.action || '');
  if (a === 'login') return login_(r.password);
  if (a === 'meta') return { ok: true, version: VER, time: now_() };

  var role = sessionRole_(r.session);
  if (!role) return { ok: false, error: 'need_login' };

  if (a === 'admins') return { ok: true, admins: admins_(!!r.refresh) };
  if (a === 'rules') return { ok: true, rules: rules_() };
  if (a === 'mothers') return { ok: true, mothers: mothers_() };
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
function tz_() { try { return ss_().getSpreadsheetTimeZone() || TZ; } catch (e) { return TZ; } }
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
  for (var k = 0; k < dayCols.length; k++) {
    var cell = str_(rows[row][dayCols[k].col - 1]);
    if (!cell) continue;
    if (NOT_MOTHER.indexOf(cell) >= 0) continue;
    if (!byMother[cell]) { byMother[cell] = 0; datesByMother[cell] = []; order.push(cell); }
    byMother[cell]++;
    datesByMother[cell].push(dayCols[k].day);
    if (!firstDay || dayCols[k].day < firstDay) firstDay = dayCols[k].day;
    if (dayCols[k].day > lastDay) lastDay = dayCols[k].day;
  }
  return {
    ok: true, sheet: sh.getName(), month: m, year: y, careRegion: careRegion,
    byMother: byMother, datesByMother: datesByMother, order: order,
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
      total: sch.ok ? daysMonth : 0, days: days, daysMonth: daysMonth, daysPrev: daysPrev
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
