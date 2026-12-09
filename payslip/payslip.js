/* 가온누리 급여명세서 — 화면 v2 (2026-12-09 · 최선임)
 *  - 근무표(`{M}월근무표`)·관리현황을 서버가 읽어 산모별 근무를 채워 줍니다.
 *  - 산모별 근무 표를 직접 고치면 기본급·만근수당·차비지원·비고가 다시 계산됩니다.
 *  - 오늘앱에서 링크로 열 때: payslip/?name=김경화&month=2026-12&mother=박화란&days=6&auto=1
 */
(function () {
  'use strict';

  /* 배포한 Apps Script 웹앱 주소 (exec) — v2.0.0 (2026-12-09 최선임) */
  var API = 'https://script.google.com/macros/s/AKfycbyVHLMXeJ-z-c5fhfcZAVY3Wlk1SJlMGp13JeLKFtLr1G-UyI-zV02k8zx-xiRcPVWmRQ/exec';
  var VER = 'v2';

  /* 비밀번호의 SHA-256 — 서버와 같은 값(평문은 저장하지 않습니다) */
  var PASS_SHA = {
    general: '4bea892882c0214c3a38a228ee02ef7a608c5de15948e3fdb1b10bacb2498ed4',
    admin: '7272293d6a5a7bc2c377b28900d9d2473bdea20f2f272980f73cd58a86bb6952'
  };
  var K_SESS = 'gn_ps_sess', K_EXP = 'gn_ps_exp', K_DRAFT = 'gn_ps_draft2';
  /* 오늘앱(홍대리)이 같은 오리진에 써 두는 초안 키 — 규격을 그대로 받아 씁니다 */
  var K_TODAY = 'gn_ps_draft';

  var SESS = '', OFFLINE = false, CUR_ID = '';

  var ST = {
    rows: [],                 /* [{mother, days, rate, region, cls, start, end}] */
    rules: { daily: 110000, fullDays: 20, fullAmount: 50000, transDefault: 5000, taxRate: 0.033 },
    daily: 110000,
    manual: { base: false, full: false, trans: false, tax: false },
    noteTouched: false,
    motherList: [],
    loadedFrom: ''
  };

  function $(id) { return document.getElementById(id); }
  function money(n) { n = Math.round(Number(n) || 0); return n ? n.toLocaleString('ko-KR') : ''; }
  function digits(el) { return String(el && el.value || '').replace(/[^0-9]/g, ''); }
  function num(el) { return Number(digits(el)) || 0; }
  function pad(s, n) { s = String(s); while (s.length < n) s = '0' + s; return s; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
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
    if (!tok) { store('local', K_SESS, null); store('local', K_EXP, null); store('session', K_SESS, null); store('session', K_EXP, null); return; }
    var kind = remember ? 'local' : 'session';
    store(kind, K_SESS, tok);
    store(kind, K_EXP, String(exp || (Date.now() + 30 * 24 * 3600 * 1000)));
  }
  function gateMsg(m) { $('gateMsg').textContent = m || ''; }

  function doLogin() {
    var pw = $('pw').value;
    if (!pw) { gateMsg('비밀번호를 입력하세요.'); return; }
    gateMsg('확인 중…');
    $('btnLogin').disabled = true;
    sha256(pw).then(function (h) {
      if (h !== PASS_SHA.general && h !== PASS_SHA.admin) {
        gateMsg('비밀번호가 맞지 않습니다.');
        $('btnLogin').disabled = false;
        return;
      }
      return api('login', { password: pw }).then(function (r) {
        $('btnLogin').disabled = false;
        if (!r || !r.ok) {
          if (r && r.error === 'locked') { gateMsg('5회 틀렸습니다. 10분 뒤에 다시 열어 주세요.'); return; }
          if (r && r.error === 'bad_password') { gateMsg('비밀번호가 맞지 않습니다. (' + (r.left || '') + '회 남음)'); return; }
          gateMsg('로그인하지 못했습니다. 잠시 뒤 다시 해 주세요.'); return;
        }
        setSession(r.session, $('remember').checked, r.exp);
        enter(false);
      });
    }).catch(function () {
      /* 서버에 못 닿아도 명세서 만들기·이미지 저장은 되게 한다(불러오기·이력만 안 됨) */
      $('btnLogin').disabled = false;
      setSession('', false);
      enter(true);
    });
  }

  function enter(offline) {
    OFFLINE = !!offline;
    $('gate').classList.add('hidden');
    $('app').classList.remove('hidden');
    $('offlineBar').classList.toggle('hidden', !OFFLINE);
    if (!OFFLINE) { loadAdmins(); loadRules(); loadMothers(); }
    paint();
    afterLogin();
  }

  function lock() {
    setSession('', false);
    SESS = '';
    CUR_ID = '';
    $('app').classList.add('hidden');
    $('gate').classList.remove('hidden');
    $('pw').value = '';
    gateMsg('');
  }

  /* ---------- 날짜 ---------- */
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2);
  }
  function monthEnd(month) {
    var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
    var d = new Date(y, m, 0);
    return y + '-' + pad(m, 2) + '-' + pad(d.getDate(), 2);
  }

  /* ---------- 기본값 ---------- */
  function blank() {
    ST.rows = [];
    ST.manual = { base: false, full: false, trans: false, tax: false };
    ST.noteTouched = false;
    ST.loadedFrom = '';
    ['f-name', 'f-from', 'f-to', 'f-hours', 'f-base', 'f-full', 'f-trans', 'f-annual', 'f-extra',
      'f-pension', 'f-health', 'f-care', 'f-employ', 'f-tax', 'f-note',
      'h-base-days', 'h-trans-days'].forEach(function (id) {
      if ($(id)) $(id).value = '';
    });
    $('f-position').value = '산모신생아건강관리사';
    $('f-month').value = today().slice(0, 7);
    $('h-base-rate').value = money(ST.daily);
    $('h-trans-rate').value = money(ST.rules.transDefault || 5000);
    $('tax-mode').value = 'total';
    $('autoFull').checked = true;
    $('loadState').textContent = '';
    $('saveState').textContent = '';
    CUR_ID = '';
    renderRows();
  }

  function bindMoney(id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', function () {
      var d = el.value.replace(/[^0-9]/g, '');
      el.value = d ? Number(d).toLocaleString('ko-KR') : '';
      if (id === 'f-tax') { $('tax-mode').value = 'manual'; ST.manual.tax = true; }
      if (id === 'f-base') ST.manual.base = true;
      if (id === 'f-full') ST.manual.full = true;
      if (id === 'f-trans') ST.manual.trans = true;
      markAuto();
      calc();
    });
  }

  function markAuto() {
    var tag = function (id, auto) {
      var el = $(id);
      if (!el) return;
      el.textContent = auto ? '' : '직접 입력';
      el.classList.toggle('on', !auto);
    };
    tag('b-base', !ST.manual.base);
    tag('b-full', !(ST.manual.full || !$('autoFull').checked));
    tag('b-trans', !ST.manual.trans);
  }

  /* ---------- 산모별 근무 표 ---------- */
  function renderRows() {
    var box = $('rowList');
    if (!ST.rows.length) {
      box.innerHTML = '<div class="empty2">아직 산모가 없습니다. <b>[↧ 불러오기]</b>로 근무표에서 채우거나 <b>[+ 산모 추가]</b>로 직접 적어 주세요.</div>';
      return;
    }
    var daily = ST.daily;
    box.innerHTML = ST.rows.map(function (r, i) {
      var cls = r.cls || '';
      return '<div class="mrow" data-i="' + i + '">' +
        '<div class="mcell mwho"><span class="mlab">산모</span>' +
          '<input class="m-mother" list="motherList" value="' + esc(r.mother) + '" placeholder="산모 이름" autocomplete="off">' +
          (cls ? '<span class="mreg">' + esc(cls) + '</span>' : '') +
        '</div>' +
        '<div class="mcell"><span class="mlab">일수</span>' +
          '<input class="m-days num" inputmode="numeric" value="' + (r.days || '') + '"></div>' +
        '<div class="mcell"><span class="mlab">차비단가</span>' +
          '<input class="m-rate num" inputmode="numeric" value="' + money(r.rate) + '"></div>' +
        '<div class="mcell msum"><span class="mlab">금액</span>' +
          '<b>' + money((Number(r.days) || 0) * (Number(r.rate) || 0)) + '</b>' +
          '<span class="mbase">' + (daily && (Number(r.days) || 0) ? '기본 ' + money((Number(r.days) || 0) * daily) : '') + '</span></div>' +
        '<div class="mcell mdel"><button class="xbtn" data-del-row="' + i + '" title="이 줄 지우기">✕</button></div>' +
        '</div>';
    }).join('');
  }

  function rowSumDays() {
    var d = 0;
    ST.rows.forEach(function (r) { d += Number(r.days) || 0; });
    return d;
  }
  function rowSumTrans() {
    var t = 0;
    ST.rows.forEach(function (r) { t += (Number(r.days) || 0) * (Number(r.rate) || 0); });
    return t;
  }

  function addRow(mother, days, rate, cls, region, start, end) {
    var nm = String(mother || '').trim();
    /* 같은 산모가 이미 표에 있으면 줄을 더 만들지 않고 일수만 맞춥니다
       (오늘앱은 초안과 링크를 함께 넘기므로 두 번 들어올 수 있습니다). */
    if (nm) {
      for (var i = 0; i < ST.rows.length; i++) {
        if (String(ST.rows[i].mother || '').trim() === nm) {
          var d = Number(days) || 0;
          if (d > (Number(ST.rows[i].days) || 0)) ST.rows[i].days = d;
          if (rate !== undefined && rate !== null && rate !== '') ST.rows[i].rate = Number(rate);
          renderRows();
          recalc();
          return;
        }
      }
    }
    ST.rows.push({
      mother: mother || '', days: Number(days) || 0,
      rate: (rate === undefined || rate === null || rate === '') ? (ST.rules.transDefault || 5000) : Number(rate),
      cls: cls || '', region: region || '', start: start || '', end: end || ''
    });
    renderRows();
    recalc();
  }

  /* ---------- 계산 ---------- */
  function calc() {
    var pay = num($('f-base')) + num($('f-full')) + num($('f-trans')) + num($('f-annual')) + num($('f-extra'));
    var mode = $('tax-mode').value;
    if (mode !== 'manual') {
      var rate = ST.rules.taxRate || 0.033;
      var baseTax = mode === 'notextra' ? pay - num($('f-extra')) : pay;
      $('f-tax').value = money(Math.round(baseTax * rate));
    }
    var ded = num($('f-pension')) + num($('f-health')) + num($('f-care')) + num($('f-employ')) + num($('f-tax'));
    $('s-pay').textContent = pay.toLocaleString('ko-KR') + '원';
    $('s-ded').textContent = ded.toLocaleString('ko-KR') + '원';
    $('s-days').textContent = rowSumDays() + '일';
    paint(pay, ded);
    draft();
  }

  /* 표·규칙대로 지급 항목을 다시 채웁니다. */
  function recalc() {
    var days = rowSumDays();
    ST.manual = { base: false, full: false, trans: false, tax: $('tax-mode').value === 'manual' };
    var daily = ST.daily || ST.rules.daily || 110000;
    $('h-base-days').value = days || '';
    $('h-base-rate').value = money(daily);
    $('f-base').value = money(days * daily);
    if ($('autoFull').checked) {
      $('f-full').value = (days >= (ST.rules.fullDays || 20)) ? money(ST.rules.fullAmount || 50000) : '';
    }
    var trans = rowSumTrans();
    $('f-trans').value = money(trans);
    $('h-trans-days').value = days || '';
    $('rowHint').textContent = days
      ? days + '일 × ' + daily.toLocaleString('ko-KR') + '원 = ' + (days * daily).toLocaleString('ko-KR') + '원'
        + (days < (ST.rules.fullDays || 20) ? ' · 만근(' + (ST.rules.fullDays || 20) + '일) 미달' : ' · 만근 포함')
      : '';
    if (!ST.noteTouched) buildNote();
    markAuto();
    calc();
  }

  function buildNote() {
    if (!ST.rows.length) { $('f-note').value = ''; return; }
    var daily = ST.daily || 110000;
    var s = ST.rows.filter(function (r) { return (Number(r.days) || 0) > 0 || r.mother; }).map(function (r) {
      var d = Number(r.days) || 0, rt = Number(r.rate) || 0;
      var one = (r.mother || '○○') + '산모님';
      if (d) one += ' ' + d + '일근무 ' + daily + '*' + d;
      if (rt && d) one += ' + 차비지원 ' + rt + '*' + d;
      return one;
    });
    $('f-note').value = s.join(' / ');
  }

  /* ---------- 미리보기 ---------- */
  function paint(pay, ded) {
    if (pay === undefined) {
      pay = num($('f-base')) + num($('f-full')) + num($('f-trans')) + num($('f-annual')) + num($('f-extra'));
      ded = num($('f-pension')) + num($('f-health')) + num($('f-care')) + num($('f-employ')) + num($('f-tax'));
    }
    var map = {
      'p-name': ($('f-name').value || '').trim(),
      'p-position': ($('f-position').value || '').trim(),
      'p-base': money(num($('f-base'))), 'p-full': money(num($('f-full'))),
      'p-trans': money(num($('f-trans'))), 'p-annual': money(num($('f-annual'))),
      'p-extra': money(num($('f-extra'))),
      'p-pension': money(num($('f-pension'))), 'p-health': money(num($('f-health'))),
      'p-care': money(num($('f-care'))), 'p-employ': money(num($('f-employ'))),
      'p-tax': money(num($('f-tax'))),
      'p-pay': money(pay), 'p-ded': money(ded),
      'p-note': ($('f-note').value || '').trim(),
      'p-hours': ($('f-hours').value || '').trim(),
      'p-total': money(pay), 'p-dedtotal': money(ded), 'p-net': money(pay - ded)
    };
    Object.keys(map).forEach(function (k) { var el = $(k); if (el) el.textContent = map[k]; });
  }

  /* ---------- 근무표에서 불러오기 ---------- */
  var prefillBusy = false;
  function doPrefill(opts) {
    opts = opts || {};
    var name = ($('f-name').value || '').trim();
    if (!name) { toast('관리사 성명을 먼저 적어 주세요.'); $('f-name').focus(); return Promise.resolve(false); }
    if (OFFLINE) { toast('서버에 연결되지 않아 근무표를 불러올 수 없습니다.'); return Promise.resolve(false); }
    if (prefillBusy) return Promise.resolve(false);
    prefillBusy = true;
    $('btnPrefill').disabled = true;
    $('loadState').textContent = '불러오는 중…';
    var month = $('f-month').value || today().slice(0, 7);
    return api('prefill', { name: name, month: month }).then(function (r) {
      prefillBusy = false;
      $('btnPrefill').disabled = false;
      if (!r || !r.ok) {
        if (r && r.error === 'need_login') { toast('로그인이 풀렸습니다. 다시 열어 주세요.'); lock(); return false; }
        var why = '';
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
    var rateArg = Number(String(opts.rate || '').replace(/[^0-9]/g, '')) || 0;
    ST.daily = rateArg || Number(r.rules && r.rules.daily) || 110000;
    ST.rules = {
      daily: ST.daily,
      fullDays: Number(r.rules.fullDays) || 20,
      fullAmount: Number(r.rules.fullAmount) || 50000,
      transDefault: Number(r.rules.transDefault) || 5000,
      taxRate: Number(r.rules.taxRate) || 0.033
    };
    ST.rules.daily = ST.daily;
    $('h-base-rate').value = money(ST.daily);
    $('h-trans-rate').value = money(ST.rules.transDefault);
    $('f-annual').value = r.rules.annualPref ? money(r.rules.annualPref) : ($('f-annual').value || '');

    ST.rows = (r.rows || []).map(function (x) {
      return {
        mother: x.mother, days: Number(x.days) || 0, rate: Number(x.transRate) || 0,
        cls: [x.regionClass, x.careClass ? '관리사 ' + x.careClass : ''].filter(Boolean).join(' · '),
        region: x.region || '', start: x.start || '', end: x.end || ''
      };
    });

    /* 링크로 넘어온 산모·일수는 표에서 그 줄을 고칩니다. */
    if (opts.mother) {
      var hit = null;
      for (var i = 0; i < ST.rows.length; i++) if (ST.rows[i].mother === opts.mother) { hit = ST.rows[i]; break; }
      if (!hit) { addRow(opts.mother, opts.days || 1, null, opts.cls); }
      else if (opts.days) { hit.days = Number(opts.days); }
    }

    if (r.month) $('f-month').value = r.month;
    if (r.from) $('f-from').value = r.from;
    if (r.to) $('f-to').value = r.to;
    ST.loadedFrom = r.schedule && r.schedule.sheet ? r.schedule.sheet : '';
    ST.noteTouched = false;

    renderRows();
    recalc();

    var days = rowSumDays();
    var msg = ST.loadedFrom
      ? ST.loadedFrom + '에서 ' + (r.name || '') + ' · ' + days + '일 · 산모 ' + ST.rows.length + '명'
      : '근무 기록이 없습니다. 표에 직접 적어 주세요.';
    if (r.unmatched && r.unmatched.length) msg += ' · 관리현황에 없는 산모: ' + r.unmatched.join(', ');
    if (r.careClass) msg += ' · 관리사 지역 ' + r.careClass;
    $('loadState').textContent = msg;
    toast(days ? '근무표에서 ' + days + '일을 채웠습니다.' : '근무 기록이 없습니다.');
  }

  /* ---------- 오늘앱에서 넘어오는 값 (링크 쿼리 · localStorage 초안) ----------
   *  오늘앱(홍대리) 규격:
   *    payslip/?from=today&name=이소원&month=2026-12&start=2026-12-10&end=2026-12-11&days=2&rate=110000&mom=김자운&note=김자운산모님 2일근무 110000*2
   *    localStorage['gn_ps_draft'] = {name, dept, position, month, from, to, hours, base, full, trans,
   *      annual, extra, pension, health, care, employ, tax, taxAuto, taxBase, note, src:'today'}
   *  - from: 출처 표시('today')와 근무시작 날짜를 겸합니다. 날짜 모양이면 근무시작으로 읽습니다.
   *  - start·end: 근무 시작·종료 날짜, days: 근무일수, rate: 일당, mom: 산모 이름, note: 비고.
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
      if (!d || typeof d !== 'object') return null;
      return d;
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

  var params = urlParams();
  var pendingParams = null;

  function hasLinkParams(p) {
    return !!(p && (p.name || p.mom || p.month || p.days || p.rate || p.start || p.end || p.note));
  }

  function afterLogin() {
    if (!pendingParams) return;
    var p = pendingParams;
    pendingParams = null;

    if (p.name) $('f-name').value = p.name;
    if (p.month) $('f-month').value = p.month;
    if (p.position) $('f-position').value = p.position;
    if (p.rate && Number(String(p.rate).replace(/[^0-9]/g, ''))) {
      ST.daily = Number(String(p.rate).replace(/[^0-9]/g, ''));
      $('h-base-rate').value = money(ST.daily);
    }
    if (p.start) $('f-from').value = p.start;
    if (p.end) $('f-to').value = p.end;
    if (!p.start && isDate(p.from)) $('f-from').value = p.from;
    if (!p.end && isDate(p.to)) $('f-to').value = p.to;
    if (p.note) { $('f-note').value = p.note; ST.noteTouched = true; }

    var mom = p.mom || p.mother || '';
    var days = p.days || '';
    /* 오늘앱(from=today)에서 온 값은 넘겨받은 그대로 먼저 채웁니다.
       이 달 근무표 전체로 다시 채우려면 [↧ 불러오기]를 누르거나 auto=1 로 엽니다. */
    var auto = (p.auto === '1') || (p.auto !== '0' && p.from !== 'today');
    if (!auto) {
      if (mom || days) { addRow(mom, days); recalc(); }
      if (p.note) { $('f-note').value = p.note; ST.noteTouched = true; }
      $('loadState').textContent = '오늘앱에서 넘겨받은 기본사항으로 채웠습니다. [↧ 불러오기]를 누르면 이 달 근무표 전체로 다시 채웁니다.';
      calc();
      return;
    }
    doPrefill({ mother: mom, days: days, rate: p.rate }).then(function (ok) {
      if (!ok && (mom || days)) {
        addRow(mom, days);
        recalc();
      }
      if (p.note) { $('f-note').value = p.note; ST.noteTouched = true; calc(); }
    });
  }

  /* ---------- 저장 ---------- */
  function collect() {
    var mode = $('tax-mode').value;
    return {
      name: ($('f-name').value || '').trim(),
      dept: '가온누리',
      position: ($('f-position').value || '산모신생아건강관리사').trim(),
      month: $('f-month').value || '',
      from: $('f-from').value || '',
      to: $('f-to').value || '',
      hours: ($('f-hours').value || '').trim(),
      base: digits($('f-base')), full: digits($('f-full')), trans: digits($('f-trans')),
      annual: digits($('f-annual')), extra: digits($('f-extra')),
      pension: digits($('f-pension')), health: digits($('f-health')), care: digits($('f-care')),
      employ: digits($('f-employ')), tax: digits($('f-tax')),
      taxAuto: mode !== 'manual', taxBase: mode === 'notextra' ? 'notextra' : 'total',
      note: ($('f-note').value || '').trim(),
      daily: ST.daily, days: rowSumDays(),
      rows: ST.rows.map(function (r) {
        return { mother: r.mother, days: Number(r.days) || 0, transRate: Number(r.rate) || 0, trans: (Number(r.days) || 0) * (Number(r.rate) || 0), region: r.region || '', cls: r.cls || '' };
      })
    };
  }

  function fill(d) {
    blank();
    $('f-name').value = d.name || '';
    $('f-position').value = d.position || '산모신생아건강관리사';
    $('f-month').value = d.month || today().slice(0, 7);
    $('f-from').value = d.from || '';
    $('f-to').value = d.to || '';
    $('f-hours').value = d.hours || '';
    ['base', 'full', 'trans', 'annual', 'extra', 'pension', 'health', 'care', 'employ', 'tax'].forEach(function (k) {
      $('f-' + k).value = money(d[k]);
    });
    $('f-note').value = d.note || '';
    $('tax-mode').value = d.taxAuto === false ? 'manual' : (d.taxBase === 'notextra' ? 'notextra' : 'total');
    if (d.daily) ST.daily = Number(d.daily) || ST.daily;
    if (d.rows && d.rows.length) {
      ST.rows = d.rows.map(function (x) {
        return { mother: x.mother, days: Number(x.days) || 0, rate: Number(x.transRate) || 0, cls: x.cls || '', region: x.region || '' };
      });
      renderRows();
    }
    ST.noteTouched = true;
    ST.manual = { base: true, full: true, trans: true, tax: d.taxAuto === false };
    markAuto();
    calc();
  }

  function save() {
    var d = collect();
    if (!d.name) { toast('성명을 먼저 적어 주세요.'); $('f-name').focus(); return; }
    if (OFFLINE) { toast('서버에 연결되지 않아 이력에 저장하지 못했습니다.'); return; }
    if (!SESS) { toast('다시 열어 주세요(로그인이 풀렸습니다).'); lock(); return; }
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
      $('saveState').textContent = r.id + ' · ' + (r.saved === 'updated' ? '수정 저장' : '새로 저장') + ' · 실수령액 ' + Number(r.totals.net).toLocaleString('ko-KR') + '원';
      toast(r.saved === 'updated' ? '수정해서 저장했습니다.' : '이력에 저장했습니다.');
      if (!$('history').classList.contains('hidden')) loadHistory();
    }).catch(function () {
      $('btnSave').disabled = false;
      $('saveState').textContent = '';
      toast('저장하지 못했습니다. 연결을 확인해 주세요.');
    });
  }

  /* ---------- 이력 ---------- */
  function loadHistory() {
    if (OFFLINE) { $('histList').innerHTML = '<div class="empty">서버에 연결되지 않아 이력을 볼 수 없습니다.</div>'; return; }
    var q = $('h-q').value.trim(), m = $('h-month').value || '';
    $('histList').innerHTML = '<div class="empty">불러오는 중…</div>';
    api('history.list', { q: q, month: m }).then(function (r) {
      if (!r || !r.ok) { $('histList').innerHTML = '<div class="empty">이력을 불러오지 못했습니다.</div>'; return; }
      if (!r.items.length) { $('histList').innerHTML = '<div class="empty">아직 저장한 명세서가 없습니다.</div>'; return; }
      var html = r.items.map(function (it) {
        var meta = (it.month || '') + (it.note ? ' · ' + it.note : '') + ' · ' + (it.created || '').slice(0, 10);
        return '<div class="hrow" data-id="' + it.id + '">' +
          '<div class="who">' + esc(it.name) + '</div>' +
          '<div class="meta">' + esc(meta) + '</div>' +
          '<div class="amt">' + Number(it.net).toLocaleString('ko-KR') + '원</div>' +
          '<div class="ops"><button class="mini" data-load="' + it.id + '">불러오기</button>' +
          '<button class="mini" data-del="' + it.id + '">삭제</button></div></div>';
      }).join('');
      $('histList').innerHTML = html + '<div class="empty" style="padding:10px 0 2px">' + r.total + '건</div>';
    }).catch(function () {
      $('histList').innerHTML = '<div class="empty">이력을 불러오지 못했습니다.</div>';
    });
  }

  function loadOne(id) {
    api('history.get', { id: id }).then(function (r) {
      if (!r || !r.ok) { toast('불러오지 못했습니다.'); return; }
      fill(r.item.data || r.item);
      CUR_ID = r.item.id;
      $('saveState').textContent = r.item.id + ' · ' + (r.item.created || '') + ' 에 만든 명세서를 불러왔습니다.';
      toast('불러왔습니다. 고쳐서 다시 저장할 수 있습니다.');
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
    var src = $('slip');
    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:-10000px;top:0;padding:18px;background:#fff;z-index:-1';
    var clone = src.cloneNode(true);
    clone.style.width = '720px';
    clone.style.maxWidth = 'none';
    box.appendChild(clone);
    document.body.appendChild(box);
    var w = Math.ceil(box.getBoundingClientRect().width) || 756;
    var h = Math.ceil(box.getBoundingClientRect().height) || 400;
    return html2canvas(box, { scale: 2, width: w, height: h, windowWidth: w + 20, backgroundColor: '#ffffff', useCORS: true, logging: false })
      .then(function (canvas) { document.body.removeChild(box); return canvas; })
      .catch(function (e) { try { document.body.removeChild(box); } catch (x) {} throw e; });
  }

  function fileName() {
    var nm = ($('f-name').value || '명세서').trim();
    var m = ($('f-month').value || today().slice(0, 7)).replace('-', '');
    return '급여명세서_' + nm + '_' + m + '.png';
  }

  function savePng() {
    $('btnPng').disabled = true;
    toast('이미지를 만드는 중…');
    snap().then(function (canvas) {
      canvas.toBlob(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = fileName();
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        $('btnPng').disabled = false;
        toast('이미지를 저장했습니다. (갤러리 · 다운로드)');
      }, 'image/png');
    }).catch(function () {
      $('btnPng').disabled = false;
      toast('이미지를 만들지 못했습니다.');
    });
  }

  function copyPng() {
    if (!navigator.clipboard || !window.ClipboardItem) { toast('이 브라우저는 복사를 지원하지 않습니다. [이미지 저장]을 써 주세요.'); return; }
    $('btnCopy').disabled = true;
    var p = snap().then(function (c) {
      return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej(new Error('blob')); }, 'image/png'); });
    });
    var item = new ClipboardItem({ 'image/png': p });
    navigator.clipboard.write([item]).then(function () {
      $('btnCopy').disabled = false;
      toast('복사했습니다. 카톡·슬랙에 붙여넣으세요.');
    }).catch(function () {
      $('btnCopy').disabled = false;
      toast('복사가 막혔습니다. [이미지 저장]으로 받아 주세요.');
    });
  }

  /* ---------- 목록·규칙 ---------- */
  function loadAdmins() {
    api('admins').then(function (r) {
      if (!r || !r.ok) return;
      $('adminList').innerHTML = (r.admins || []).map(function (a) {
        return '<option value="' + esc(a.n) + '">' + esc(a.n) + '</option>';
      }).join('');
    }).catch(function () {});
  }

  function loadMothers() {
    api('mothers').then(function (r) {
      if (!r || !r.ok) return;
      ST.motherList = r.mothers || [];
      var dl = document.createElement('datalist');
      dl.id = 'motherList';
      dl.innerHTML = ST.motherList.map(function (m) {
        return '<option value="' + esc(m.n) + '">' + esc(m.region || '') + '</option>';
      }).join('');
      var old = $('motherList');
      if (old) old.parentNode.removeChild(old);
      document.body.appendChild(dl);
    }).catch(function () {});
  }

  function loadRules() {
    api('rules').then(function (r) {
      if (!r || !r.ok) return;
      ST.rules = {
        daily: Number(r.rules.daily) || 110000,
        fullDays: Number(r.rules.fullDays) || 20,
        fullAmount: Number(r.rules.fullAmount) || 50000,
        transDefault: Number(r.rules.transDefault) || 5000,
        taxRate: Number(r.rules.taxRate) || 0.033
      };
      ST.daily = ST.rules.daily;
      $('h-base-rate').value = money(ST.rules.daily);
      $('h-trans-rate').value = money(ST.rules.transDefault);
      if (!ST.rows.length) calc();
    }).catch(function () {});
  }

  /* ---------- 임시 저장 ---------- */
  var draftTimer = null;
  function draft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(function () {
      try { localStorage.setItem(K_DRAFT, JSON.stringify(collect())); } catch (e) {}
    }, 400);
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
          recalc();
          $('f-note').value = td.note || '';
          ST.noteTouched = true;
          calc();
        }
        $('loadState').textContent = '오늘앱에서 넘겨받은 기본사항으로 채웠습니다. [↧ 불러오기]를 누르면 이 달 근무표 전체로 다시 채웁니다.';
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

  /* ---------- 시작 ---------- */
  function boot() {
    blank();
    ['f-base', 'f-full', 'f-trans', 'f-annual', 'f-extra', 'f-pension', 'f-health', 'f-care', 'f-employ', 'f-tax',
      'h-base-days', 'h-base-rate', 'h-trans-days', 'h-trans-rate'].forEach(bindMoney);

    ['f-name', 'f-position', 'f-month', 'f-from', 'f-to', 'f-hours'].forEach(function (id) {
      $(id).addEventListener('input', function () { calc(); });
      $(id).addEventListener('change', function () { calc(); });
    });
    $('f-note').addEventListener('input', function () { ST.noteTouched = true; calc(); });

    $('tax-mode').addEventListener('change', function () { ST.manual.tax = $('tax-mode').value === 'manual'; markAuto(); calc(); });
    $('btnTax').addEventListener('click', function () {
      if ($('tax-mode').value === 'manual') { toast('직접 입력 상태입니다. 3.3% 자동을 고르면 다시 계산합니다.'); return; }
      ST.manual.tax = false;
      calc();
      toast('3.3%로 다시 계산했습니다.');
    });

    $('btnPrefill').addEventListener('click', function () { doPrefill(); });
    $('btnRecalc').addEventListener('click', function () { recalc(); toast('표·규칙대로 다시 계산했습니다.'); });
    $('btnNote').addEventListener('click', function () { ST.noteTouched = false; buildNote(); calc(); toast('비고 문구를 다시 만들었습니다.'); });
    $('autoFull').addEventListener('change', function () { recalc(); });
    $('btnAddRow').addEventListener('click', function () { addRow('', 0, ST.rules.transDefault); recalc(); renderRows(); });

    /* 표 입력 */
    $('rowList').addEventListener('input', function (e) {
      var el = e.target, box = el.closest ? el.closest('.mrow') : null;
      if (!box) return;
      var i = Number(box.getAttribute('data-i'));
      if (!ST.rows[i]) return;
      if (el.classList.contains('m-days')) {
        el.value = el.value.replace(/[^0-9]/g, '');
        ST.rows[i].days = Number(el.value) || 0;
        var amt = box.querySelector('.msum b');
        if (amt) amt.textContent = money((ST.rows[i].days || 0) * (ST.rows[i].rate || 0));
        var bamt = box.querySelector('.mbase');
        if (bamt) bamt.textContent = (ST.daily && ST.rows[i].days) ? '기본 ' + money((ST.rows[i].days || 0) * (ST.daily || 0)) : '';
        recalc();
      } else if (el.classList.contains('m-rate')) {
        var d = el.value.replace(/[^0-9]/g, '');
        el.value = d ? Number(d).toLocaleString('ko-KR') : '';
        ST.rows[i].rate = Number(d) || 0;
        var amt2 = box.querySelector('.msum b');
        if (amt2) amt2.textContent = money((ST.rows[i].days || 0) * (ST.rows[i].rate || 0));
        recalc();
      } else if (el.classList.contains('m-mother')) {
        ST.rows[i].mother = el.value;
        if (!ST.noteTouched) buildNote();
        calc();
      }
    });
    $('rowList').addEventListener('click', function (e) {
      var del = e.target.getAttribute && e.target.getAttribute('data-del-row');
      if (del === null || del === undefined) return;
      ST.rows.splice(Number(del), 1);
      renderRows();
      recalc();
    });

    document.querySelectorAll('[data-calc]').forEach(function (b) {
      b.addEventListener('click', function () {
        var kind = b.getAttribute('data-calc');
        if (kind === 'base') {
          var d = Number(digits($('h-base-days'))), r = Number(digits($('h-base-rate')));
          if (!d || !r) { toast('일수와 일당을 적어 주세요.'); return; }
          $('f-base').value = money(d * r);
          ST.manual.base = true;
        } else {
          var td = Number(digits($('h-trans-days'))) || Number(digits($('h-base-days')));
          var tr = Number(digits($('h-trans-rate')));
          if (!td || !tr) { toast('일수와 차비를 적어 주세요.'); return; }
          $('f-trans').value = money(td * tr);
          ST.manual.trans = true;
        }
        markAuto();
        calc();
      });
    });

    $('btnLogin').addEventListener('click', doLogin);
    $('pw').addEventListener('keydown', function (e) { if (e.key === 'Enter') doLogin(); });
    $('btnLock').addEventListener('click', lock);
    $('ver').textContent = VER;

    $('btnPng').addEventListener('click', savePng);
    $('btnCopy').addEventListener('click', copyPng);
    $('btnSave').addEventListener('click', save);

    $('btnNew').addEventListener('click', function () {
      if (!confirm('새 명세서로 시작할까요?\n지금 화면의 내용은 지워집니다(이력에 저장한 것은 남습니다).')) return;
      try { localStorage.removeItem(K_DRAFT); } catch (e) {}
      blank(); calc();
    });

    $('btnHistory').addEventListener('click', function () {
      var h = $('history');
      h.classList.toggle('hidden');
      if (!h.classList.contains('hidden')) { loadHistory(); h.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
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

    /* 오늘앱에서 넘어온 링크 */
    if (hasLinkParams(params)) pendingParams = params;

    if (!restoreDraft()) {
      if (pendingParams && pendingParams.name) $('f-name').value = pendingParams.name;
      if (pendingParams && pendingParams.month) $('f-month').value = pendingParams.month;
    }
    calc();

    var tok = read(K_SESS), exp = Number(read(K_EXP) || 0);
    if (tok && exp > Date.now()) {
      SESS = tok;
      enter(false);
      api('meta').then(function () {}).catch(function () {});
    } else {
      $('gate').classList.remove('hidden');
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
