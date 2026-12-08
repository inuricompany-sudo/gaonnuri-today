/* 가온누리 급여명세서 — 화면 (2026-12-08 · 탄야깐) */
(function () {
  'use strict';

  /* 배포한 Apps Script 웹앱 주소 (exec) */
  var API = 'https://script.google.com/macros/s/AKfycbyKI6ZXYK8Vw-aEulzQ4pNxfpu_PjJUvwZ8RoooHizPdJrtodjHMEYyIaJ-EP8tIxf4_w/exec';
  var VER = 'v1';

  /* 비밀번호의 SHA-256 — 서버와 같은 값(평문은 저장하지 않습니다) */
  var PASS_SHA = {
    general: '4bea892882c0214c3a38a228ee02ef7a608c5de15948e3fdb1b10bacb2498ed4',
    admin: '7272293d6a5a7bc2c377b28900d9d2473bdea20f2f272980f73cd58a86bb6952'
  };
  var K_SESS = 'gn_ps_sess', K_EXP = 'gn_ps_exp', K_DRAFT = 'gn_ps_draft';

  var SESS = '', OFFLINE = false, CUR_ID = '', CURRENT = null, ADMINS = [];

  function $(id) { return document.getElementById(id); }
  function q(sel) { return document.querySelector(sel); }
  function money(n) { n = Math.round(Number(n) || 0); return n ? n.toLocaleString('ko-KR') : ''; }
  function digits(el) { return String(el && el.value || '').replace(/[^0-9]/g, ''); }
  function num(el) { return Number(digits(el)) || 0; }
  function pad(s, n) { s = String(s); while (s.length < n) s = '0' + s; return s; }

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
      /* 서버에 못 닿아도 명세서 만들기·이미지 저장은 되게 한다(이력만 안 됨) */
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
    if (!OFFLINE) loadAdmins();
    paint();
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

  /* ---------- 기본값 ---------- */
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2);
  }

  function blank() {
    ['f-name', 'f-from', 'f-to', 'f-hours', 'f-base', 'f-full', 'f-trans', 'f-annual', 'f-extra',
      'f-pension', 'f-health', 'f-care', 'f-employ', 'f-tax', 'f-note',
      'h-base-days', 'h-trans-days', 'n-mom', 'n-tag', 'n-days', 'n-tdays'].forEach(function (id) {
      if ($(id)) $(id).value = '';
    });
    $('f-position').value = '산모신생아건강관리사';
    $('h-base-rate').value = '110,000';
    $('h-trans-rate').value = '5,000';
    $('n-rate').value = '110,000';
    $('n-trate').value = '5,000';
    $('tax-mode').value = 'total';
    CURRENT = today();
    $('f-month').value = CURRENT.slice(0, 7);
    $('notePreview').textContent = '';
    CUR_ID = '';
    $('saveState').textContent = '';
  }

  /* ---------- 숫자 입력 ---------- */
  function bindMoney(id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', function () {
      var d = el.value.replace(/[^0-9]/g, '');
      el.value = d ? Number(d).toLocaleString('ko-KR') : '';
      if (id === 'f-tax') $('tax-mode').value = 'manual';
      calc();
    });
  }

  function calc() {
    var pay = num($('f-base')) + num($('f-full')) + num($('f-trans')) + num($('f-annual')) + num($('f-extra'));
    var mode = $('tax-mode').value;
    if (mode !== 'manual') {
      var baseTax = mode === 'notextra' ? pay - num($('f-extra')) : pay;
      $('f-tax').value = money(Math.round(baseTax * 0.033));
    }
    var ded = num($('f-pension')) + num($('f-health')) + num($('f-care')) + num($('f-employ')) + num($('f-tax'));
    $('s-pay').textContent = pay.toLocaleString('ko-KR') + '원';
    $('s-ded').textContent = ded.toLocaleString('ko-KR') + '원';
    paint(pay, ded);
    draft();
  }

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

  /* ---------- 비고 도우미 ---------- */
  function buildNote() {
    var mom = ($('n-mom').value || '').trim() || '○○';
    var tag = ($('n-tag').value || '').trim();
    var days = digits($('n-days'));
    var rate = digits($('n-rate')) || '0';
    var tdays = digits($('n-tdays')) || days;
    var trate = digits($('n-trate')) || '0';
    var s = mom + '산모님' + (tag ? '(' + tag + ')' : '');
    if (days) s += ' ' + days + '일근무 ' + rate + '*' + days;
    if (trate && Number(trate) > 0) s += ' + 차비지원 ' + trate + '*' + tdays;
    $('f-note').value = s;
    $('notePreview').textContent = s;
    if ($('n-apply').checked) {
      if (days && Number(rate)) $('f-base').value = money(Number(days) * Number(rate));
      if (trate && Number(trate)) $('f-trans').value = money(Number(tdays) * Number(trate));
    }
    calc();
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
      note: ($('f-note').value || '').trim()
    };
  }

  function fill(d) {
    blank();
    $('f-name').value = d.name || '';
    $('f-position').value = d.position || '산모신생아건강관리사';
    $('f-month').value = d.month || '';
    $('f-from').value = d.from || '';
    $('f-to').value = d.to || '';
    $('f-hours').value = d.hours || '';
    ['base', 'full', 'trans', 'annual', 'extra', 'pension', 'health', 'care', 'employ', 'tax'].forEach(function (k) {
      $('f-' + k).value = money(d[k]);
    });
    $('f-note').value = d.note || '';
    $('tax-mode').value = d.taxAuto === false ? 'manual' : (d.taxBase === 'notextra' ? 'notextra' : 'total');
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

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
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

  /* ---------- 관리사 목록 ---------- */
  function loadAdmins() {
    api('admins').then(function (r) {
      if (!r || !r.ok) return;
      ADMINS = r.admins || [];
      $('adminList').innerHTML = ADMINS.map(function (a) {
        return '<option value="' + esc(a.n) + '">' + esc(a.n) + '</option>';
      }).join('');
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
    try {
      var raw = localStorage.getItem(K_DRAFT);
      if (!raw) return false;
      var d = JSON.parse(raw);
      if (!d || (!d.name && !d.base)) return false;
      fill(d);
      return true;
    } catch (e) { return false; }
  }

  /* ---------- 시작 ---------- */
  function boot() {
    blank();
    ['f-base', 'f-full', 'f-trans', 'f-annual', 'f-extra', 'f-pension', 'f-health', 'f-care', 'f-employ', 'f-tax',
      'h-base-days', 'h-base-rate', 'h-trans-days', 'h-trans-rate', 'n-days', 'n-rate', 'n-tdays', 'n-trate'].forEach(bindMoney);

    ['f-name', 'f-position', 'f-month', 'f-from', 'f-to', 'f-hours', 'f-note'].forEach(function (id) {
      $(id).addEventListener('input', function () { calc(); });
      $(id).addEventListener('change', function () { calc(); });
    });

    $('tax-mode').addEventListener('change', function () { calc(); });
    $('btnTax').addEventListener('click', function () {
      if ($('tax-mode').value === 'manual') { toast('직접 입력 상태입니다. 3.3% 자동을 고르면 다시 계산합니다.'); return; }
      calc();
      toast('3.3%로 다시 계산했습니다.');
    });
    $('btnNote').addEventListener('click', buildNote);

    document.querySelectorAll('[data-calc]').forEach(function (b) {
      b.addEventListener('click', function () {
        var kind = b.getAttribute('data-calc');
        if (kind === 'base') {
          var d = Number(digits($('h-base-days'))), r = Number(digits($('h-base-rate')));
          if (!d || !r) { toast('일수와 일당을 적어 주세요.'); return; }
          $('f-base').value = money(d * r);
        } else {
          var td = Number(digits($('h-trans-days'))) || Number(digits($('h-base-days')));
          var tr = Number(digits($('h-trans-rate')));
          if (!td || !tr) { toast('일수와 차비를 적어 주세요.'); return; }
          $('f-trans').value = money(td * tr);
        }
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

    restoreDraft();
    calc();

    var tok = read(K_SESS), exp = Number(read(K_EXP) || 0);
    if (tok && exp > Date.now()) {
      SESS = tok;
      enter(false);
      api('admins').then(function (r) {
        if (r && r.error === 'need_login') { lock(); toast('30일 기억이 끝났습니다. 다시 열어 주세요.'); }
      }).catch(function () {});
    } else {
      $('gate').classList.remove('hidden');
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
