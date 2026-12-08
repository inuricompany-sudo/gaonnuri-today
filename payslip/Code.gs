/**
 * 가온누리 급여명세서 API (2026-12-08 · 탄야깐)
 *  - 급여명세서 웹앱(https://inuricompany-sudo.github.io/gaonnuri-today/payslip/)의 서버입니다.
 *  - 시트 「가온누리 급여명세서」의 `급여명세서_이력`·`관리사` 탭만 읽고 씁니다.
 *  - 비밀번호는 평문이 아니라 SHA-256 값만 둡니다. 로그인하면 30일짜리 서명 토큰을 돌려줍니다.
 *  - 이력 저장·수정·삭제는 모두 로그인 토큰이 있어야 합니다.
 */
var SHEET_ID = '1KIsVvsgzZJjvQIdK_kzv8mP-Ll-6ijGI_e9m-vRYD5A';
var TZ = 'Asia/Seoul';
var VER = '1.0.0';

var TAB_H = '급여명세서_이력';
var TAB_A = '관리사';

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
  if (a === 'history.list') return list_(r);
  if (a === 'history.get') return get_(r.id);
  if (a === 'history.save') return save_(r.id, r.data || {}, role);
  if (a === 'history.delete') return remove_(r.id);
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
      sh.getRange('W:X').setNumberFormat('yyyy-mm-dd hh:mm');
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
      note: str_(d.note), pay: v.pay, ded: v.ded, net: v.net
    };
    var created = row ? findCreated_(all, row) : new Date();
    if (!(created instanceof Date)) created = new Date();
    var line = [idNow, name, month, payload.from, payload.to, payload.hours,
      v.base, v.full, v.trans, v.annual, v.extra, v.pay,
      v.pension, v.health, v.care, v.employ, v.tax, v.ded, v.net,
      payload.note, JSON.stringify(payload), role === 'admin' ? '관리자' : '일반', created, new Date()];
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
