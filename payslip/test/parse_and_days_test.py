#!/usr/bin/env python3
"""급여명세서 API(Code.gs) 단위 시험 — 근무표의 (카드)·(실근무X) 칸은 급여 일수에서 빼고, (소급)은 급여 일수에 포함하는지 확인.

quickjs 로 Code.gs 를 그대로 불러와, Apps Script 객체(SpreadsheetApp·CacheService 등)만 가짜로 채운 뒤
schedule_() · prefill_() · monthly_() 를 실제 코드 그대로 실행합니다.

사용:  pip install quickjs  →  python3 payslip/test/parse_and_days_test.py [Code.gs경로]
       (2027-01-02부터 Code.gs 는 공개 저장소에서 제거되어 비공개 저장소 inuricompany-sudo/all 의
        gaonnuri-today/payslip/Code.gs 에만 있습니다 — 경로 인자 또는 PAYSLIP_CODE 환경변수로 주세요)
"""
import json
import os
import sys

import quickjs

_HERE = os.path.dirname(os.path.abspath(__file__))
CODE = sys.argv[1] if len(sys.argv) > 1 else (os.environ.get('PAYSLIP_CODE') or os.path.join(_HERE, '..', 'Code.gs'))
if not os.path.exists(CODE):
    sys.exit('Code.gs 를 찾을 수 없습니다: %s\n'
             '  2027-01-02부터 Code.gs 는 공개 저장소에서 제거되어 비공개 저장소 inuricompany-sudo/all 의 '
             'gaonnuri-today/payslip/Code.gs 에만 있습니다. 그 파일 경로를 인자 또는 PAYSLIP_CODE 환경변수로 주세요.' % CODE)

PRELUDE = r'''
/* ---- Apps Script 가짜 객체 ---- */
var __sheets = {};      /* 이름 → 값 배열(2차원) */
var __lastSheet = '';

function Sheet(name, values) {
  this.name = name; this.values = values;
  this.getName = function () { return name; };
  this.getLastRow = function () { return values.length; };
  this.getLastColumn = function () {
    var n = 0;
    for (var i = 0; i < values.length; i++) if (values[i].length > n) n = values[i].length;
    return n;
  };
  this.getRange = function (r, c, nr, nc) {
    nr = nr || 1; nc = nc || 1;
    return {
      getValues: function () {
        var out = [];
        for (var i = 0; i < nr; i++) {
          var row = [];
          for (var j = 0; j < nc; j++) {
            var src = values[r - 1 + i] || [];
            var v = src[c - 1 + j];
            row.push(v === undefined || v === null ? '' : v);
          }
          out.push(row);
        }
        return out;
      }
    };
  };
  this.setFrozenRows = function () {};
  this.appendRow = function () {};
}

var SpreadsheetApp = {
  openById: function (id) {
    return {
      getSpreadsheetTimeZone: function () { return 'Asia/Seoul'; },
      getSheetByName: function (n) { __lastSheet = n; return __sheets[n] ? new Sheet(n, __sheets[n]) : null; },
      getSheets: function () { var o = []; for (var k in __sheets) o.push(new Sheet(k, __sheets[k])); return o; },
      insertSheet: function (n) { __sheets[n] = []; return new Sheet(n, __sheets[n]); }
    };
  }
};
var CacheService = { getScriptCache: function () { return { get: function () { return null; }, put: function () {}, remove: function () {}, getAll: function () { return {}; }, putAll: function () {} }; } };
var PropertiesService = { getScriptProperties: function () { return { getProperty: function (k) { return k === 'PS_SECRET' ? 'test-secret' : ''; } }; } };
var Utilities = {
  formatDate: function (d, tz, fmt) {
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    if (fmt === 'yyyy-MM-dd HH:mm:ss') return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
    if (fmt === 'yyyy-MM') return d.getFullYear() + '-' + p(d.getMonth() + 1);
    if (fmt === 'yyyy-MM-dd') return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    if (fmt === 'M') return String(d.getMonth() + 1);
    if (fmt === 'yyyy') return String(d.getFullYear());
    return d.toISOString();
  }
};
var ContentService = { createTextOutput: function (s) { return { setMimeType: function () { return s; } }; }, MimeType: { JSON: 'json' } };
var UrlFetchApp = { fetch: function () { throw new Error('no network in test'); } };
var Logger = { log: function () {} };
'''

TESTS = r'''
/* ---- 시험 ---- */
var fails = [], passes = 0;
function ok(cond, msg, extra) {
  if (cond) { passes++; return; }
  fails.push(msg + (extra === undefined ? '' : '  ← ' + JSON.stringify(extra)));
}
function eq(a, b, msg) { ok(JSON.stringify(a) === JSON.stringify(b), msg, { got: a, want: b }); }

/* 실제 12월근무표와 같은 모양: 1행 일자, 2행 성명/인원, 3행부터 관리사 */
function roster(rows) {
  var head = ['일자', '지역', '상태'];
  for (var d = 1; d <= 31; d++) head.push(' ' + d);
  head.push('합계');
  var v = [head, ['성명', '', ''].concat(new Array(31).fill('')).concat(['0명'])];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i], line = [r.name, r.region || '', r.state || '근무'];
    for (var k = 1; k <= 31; k++) line.push(r.cells[k] || '');
    var cnt = 0;
    for (var k2 = 1; k2 <= 31; k2++) if (r.cells[k2]) cnt++;
    line.push(String(cnt));
    v.push(line);
  }
  __sheets = { '12월근무표': v, '11월근무표': [head] };
  return v;
}

/* ---------- 1. parseCell_ ---------- */
eq(parseCell_('선지혜'), [{ name: '선지혜', excluded: false, tag: '', text: '선지혜' }], '1-1 평범한 이름');
eq(parseCell_('선지혜(카드)'), [{ name: '선지혜', excluded: true, tag: '카드', text: '선지혜(카드)' }], '1-2 (카드) 제외');
eq(parseCell_('선지혜(소급)'), [{ name: '선지혜', excluded: false, tag: '', text: '선지혜(소급)' }], '1-3 (소급) 은 급여 일수에 포함 — 제외 아님');
eq(parseCell_('선지혜(실근무X)')[0].excluded, true, '1-4 (실근무X) 제외');
eq(parseCell_('선지혜(실근무x)')[0].excluded, true, '1-5 (실근무x) 소문자도 제외');
eq(parseCell_('선지혜(카드만)')[0].excluded, true, '1-6 (카드만) 제외');
eq(parseCell_('선지혜（카드）')[0].excluded, true, '1-7 전각 괄호도 제외');
eq(parseCell_('김옥자(오전)'), [{ name: '김옥자', excluded: false, tag: '', text: '김옥자(오전)' }], '1-8 다른 메모는 이름만');
eq(parseCell_('김자운/선지혜(소급)').map(function (x) { return [x.name, x.excluded]; }),
   [['김자운', false], ['선지혜', false]], '1-9 한 칸에 둘 — 소급도 급여 일수에 포함');
eq(parseCell_('김자운 · 선지혜(카드)').map(function (x) { return [x.name, x.excluded]; }),
   [['김자운', false], ['선지혜', true]], '1-10 가운뎃점 구분');
eq(parseCell_(''), [], '1-11 빈 칸');

/* ---------- 2. schedule_ ---------- */
roster([{ name: '이소원', region: '계룡', cells: {
  1: '이명숙', 2: '이명숙', 3: '선지혜(카드)', 4: '김자운/선지혜(소급)', 5: '선지혜', 6: '휴', 8: '선지혜(실근무X)' } }]);
var s = schedule_('이소원', '2026-12');
eq(s.ok, true, '2-1 근무표를 읽음');
eq(s.byMother, { '이명숙': 2, '김자운': 1, '선지혜': 2 }, '2-2 급여 일수 — 카드·실근무X 는 빼고 소급은 셈');
eq(s.datesByMother['선지혜'], [4, 5], '2-3 선지혜 근무일 = 소급 4일 + 실근무 5일');
eq(s.cardByMother, { '선지혜': 2 }, '2-4 뺀 날은 참고로 따로 (3·8일)');
eq(s.cardDays, 2, '2-5 뺀 날 합계 2일');
eq(s.excluded.length, 2, '2-6 뺀 칸 목록 2건');
eq(s.excluded.map(function (x) { return [x.mother, x.day, x.tag]; }),
   [['선지혜', 3, '카드'], ['선지혜', 8, '실근무X']], '2-7 뺀 칸의 산모·날짜·표기');
eq([s.firstDate, s.lastDate], ['2026-12-01', '2026-12-05'], '2-8 근무기간은 실제 출근일 기준');
eq(s.order, ['이명숙', '김자운', '선지혜'], '2-9 산모 순서(실제 출근한 날짜 순)');

/* 카드만 적힌 산모만 있는 관리사 → 급여 일수 0, 뺀 날만 남음 */
roster([{ name: '이나연', region: '계룡', cells: { 1: '선지혜', 2: '선지혜(카드)' } }]);
var s2 = schedule_('이나연', '2026-12');
eq(s2.byMother, { '선지혜': 1 }, '2-10 대타로 실제 간 날은 남고');
eq(s2.cardByMother, { '선지혜': 1 }, '2-11 (카드)만 찍은 날은 빠짐');

/* 표기가 없던 기존 근무표는 그대로 (회귀) */
roster([{ name: '김경화', region: '연산', cells: { 1: '박화란', 2: '박화란', 3: '박화란' } }]);
var s3 = schedule_('김경화', '2026-12');
eq(s3.byMother, { '박화란': 3 }, '2-12 기존 표기 그대로면 3일');
eq(s3.cardDays, 0, '2-13 뺀 날 없음');

/* 휴·연차 같은 표시는 그대로 세지 않음 */
roster([{ name: '김순희', region: '대전', cells: { 1: '천재이', 2: '휴', 3: '연차', 4: '-' } }]);
var s4 = schedule_('김순희', '2026-12');
eq(s4.byMother, { '천재이': 1 }, '2-14 휴·연차·- 는 근무일이 아님');

/* ---------- 3. prefill_ (급여 계산까지) ---------- */
settings_ = function () { return { '일당': 110000, '만근기준일수': 20, '만근수당': 50000, '교통비기본': 5000, '소득세율': 0.033 }; };
wagePrefs_ = function () { return {}; };
mgmtMap_ = function () { return {}; };
transRate_ = function () { return { amount: 5000, matched: true }; };

roster([{ name: '이소원', region: '계룡', cells: {
  1: '이명숙', 2: '이명숙', 3: '선지혜(카드)', 4: '김자운/선지혜(소급)', 5: '선지혜' } }]);
var p = prefill_({ name: '이소원', month: '2026-12' });
eq(p.ok, true, '3-1 prefill 응답');
eq(p.rows.map(function (r) { return [r.mother, r.days]; }), [['이명숙', 2], ['김자운', 1], ['선지혜', 2]], '3-2 산모별 급여 일수 (소급 포함)');
eq(p.totals.days, 5, '3-3 기본급 일수 5일 (카드만 빼고 소급은 셈)');
eq(p.totals.base, 550000, '3-4 기본급 110,000 × 5');
eq(p.totals.trans, 25000, '3-5 차비 5,000 × 5');
eq(p.excluded.days, 1, '3-6 뺀 날 1일을 참고로 돌려줌');
eq(p.excluded.byMother, { '선지혜': 1 }, '3-7 뺀 날 산모별');
eq(p.monthlyDays, 5, '3-8 그 달 총 근무일수 (소급 포함)');
eq(p.monthly.full, false, '3-9 만근(20일) 미달');
eq(p.totals.full, 0, '3-10 만근수당 0');
eq(p.from, '2026-12-01', '3-11 근무시작'); eq(p.to, '2026-12-05', '3-12 근무종료');

/* 만근 판정: 실제 출근이 20일이면 카드가 섞여 있어도 만근 */
var cells = {};
for (var d = 1; d <= 20; d++) cells[d] = '이명숙';
for (var d2 = 21; d2 <= 22; d2++) cells[d2] = '이명숙(카드)';
roster([{ name: '이소원', region: '계룡', cells: cells }]);
var p2 = prefill_({ name: '이소원', month: '2026-12' });
eq(p2.monthlyDays, 20, '3-13 카드 2일을 뺀 20일');
eq(p2.monthly.full, true, '3-14 20일이라 만근');
eq(p2.totals.full, 50000, '3-15 만근수당 50,000');
eq(p2.totals.base, 2200000, '3-16 기본급 110,000 × 20');

/* ---------- 4. monthly_ (오늘앱 단일 산모 진입) ---------- */
roster([{ name: '이소원', region: '계룡', cells: { 1: '이명숙', 2: '선지혜(카드)', 3: '선지혜(소급)' } }]);
var m1 = monthly_({ name: '이소원', month: '2026-12' });
eq(m1.monthlyDays, 2, '4-1 monthly 도 소급은 급여 일수에 셈');
eq(m1.byMother, { '이명숙': 1, '선지혜': 1 }, '4-2 산모별도 소급 포함');
eq(m1.cardDays, 1, '4-3 뺀 날 1일 참고');
eq(m1.full, false, '4-4 만근 아님');

/* ---------- 5. 2026-12-22 예찬 님 확정 — (소급)은 카드를 늦게 찍었을 뿐 급여는 정상: 급여 일수에 포함 ---------- */
var rc = {};
for (var d3 = 1; d3 <= 7; d3++) rc[d3] = '최은정';
for (var d4 = 8; d4 <= 10; d4++) rc[d4] = '최은정(소급)';
roster([{ name: '강순기', region: '논산', cells: rc }]);
var p5 = prefill_({ name: '강순기', month: '2026-12' });
eq(p5.rows.map(function (r) { return [r.mother, r.days]; }), [['최은정', 10]], '5-1 최은정 7일 + 소급 3일 = 급여 10일');
eq(p5.totals.days, 10, '5-2 급여 일수 10일');
eq(p5.totals.base, 1100000, '5-3 기본급 110,000 × 10');
eq(p5.excluded.days, 0, '5-4 (소급)은 제외되지 않음');
eq(p5.monthlyDays, 10, '5-5 월 총 근무일수 10일');
eq(p5.schedule.cardDays, 0, '5-6 참고용 뺀 날 0일');

/* ---------- 결과 ---------- */
var out = { ok: fails.length === 0, passes: passes, fails: fails };
JSON.stringify(out);
'''


def main():
    ctx = quickjs.Context()
    src = open(CODE, encoding='utf-8').read()
    ctx.eval(PRELUDE)
    ctx.eval(src)
    res = json.loads(ctx.eval(TESTS))
    print(f"통과 {res['passes']} · 실패 {len(res['fails'])}")
    for f in res['fails']:
        print("  ✗", f)
    return 0 if res['ok'] else 1


if __name__ == '__main__':
    sys.exit(main())
