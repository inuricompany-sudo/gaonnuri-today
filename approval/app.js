/* 가온누리 최종 결재함 — 계룡알림 v1.1.0 (2026-12-08)
 * 화면은 여기(GitHub Pages)에 있고, 데이터·발송은 Apps Script 결재 API 가 합니다.
 * 비밀번호는 저장하지 않고, 서버가 준 30일 토큰만 localStorage 에 둡니다.
 * v10(2026-12-16, 예찬님 지시): 카드에서 바로 여는 발송문서 미리보기(첨부 PDF·전자서명 문서·본문),
 *   전자서명 대기 건 오전 일괄 발송(중복 제외·확인 목록·실패 시 중단, 보건소메일 제외).
 * v11(2026-12-16, 예찬님·탄야깐 기준): 당분간 수동 발송 — 완성 문서는 대기열에만 두고 직접 확인 후
 *   개별 승인합니다. 일괄 발송은 해당 자동결제 토글(계약서·종료안내문)이 ON인 건만 허용하고,
 *   OFF(기본=수동)인 건은 대기열에 남겨 미리보기·개별 승인으로만 처리합니다.
 * v13(2026-12-31): 오늘앱 내장(?embed=1) · 무재로그인 — esign/payslip 과 같은 규칙.
 *   같은 출처(부모 창)가 보낸 gn-embed-auth 를 받아, 오늘앱이 admin 권한일 때만 그 비밀번호로
 *   이 앱 서버(login)를 한 번 시도합니다(코드에 비밀번호 없음 · 서버 판정). 실패하면 조용히 로그인 화면만.
 *   저장된 30일 토큰·수동 로그인·잠금은 그대로입니다.
 * v14(2027-01-01, 순희님 지시): 이미 완료된 건은 기본(대기) 목록에서 자동으로 숨깁니다.
 *   완료 판정은 결재큐 상태(완료·승인·발송중·반려·실패·취소)뿐 아니라 실제 전자결재 정보
 *   (전자서명 앱 완료 done → signed · 발송완료 sent · esignDone)를 함께 봅니다.
 *   대기 중이지만 전자서명이 끝난 건은 [완료] 탭에서 서명 완료 이력으로 볼 수 있습니다.
 *   승인·수동 완료·반려 직후에는 응답 즉시 목록에서 사라지게 하고 서버 목록도 다시 받습니다.
 *   결재 API 의 signed 가 비어 있는 전자서명 대기 건은 전자서명 앱 get 을 토큰으로 경량 조회해
 *   실제 status=완료 면 signed 를 채워 숨깁니다(읽기 전용 · 링크 토큰이 바뀐 건 보완).
 */
var API = 'https://script.google.com/macros/s/AKfycbx63Tv3Qx46mKS5yvETEIb1zbVC_qcPVsAbh2IMHXL-bynjcsJKZD-LjBxw41Ly3MX2jg/exec';
var KEY_AUTH = 'gaon_approval_auth_v1';
var KEY_CACHE = 'gaon_approval_cache_v1';
var ESIGN_API = 'https://script.google.com/macros/s/AKfycbxNkgjaS8ERq4ZYywNroxxsROdofkLe6HEzxQDRnFSraBJGu0yKoXAEE5zc0ZpcI5G8/exec';

/* v13: 오늘앱 내장(?embed=1) 자동 로그인 상태 */
var EMBED = /[?&]embed=1(&|$)/.test(location.search);
var EMBED_PIN = '', EMBED_TRIED = false, EMBED_BUSY = false, EMBED_BLOCK = false, EMBED_TIMER = null;

var state = {
  auth: null,          // { session: '...', exp: 123456789 }
  items: [],
  settings: {},
  counts: { 대기: 0, 완료: 0, 전체: 0 },
  tab: 'wait',
  busy: false,
  reloadQueued: false,
  lastTime: '',
  detail: null
};

function $(id) { return document.getElementById(id); }

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function bridge() {
  return (typeof window.GyeryongBridge !== 'undefined' && window.GyeryongBridge) ? window.GyeryongBridge : null;
}

var toastTimer = null;
function toast(msg) {
  var t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 2600);
}

function api(payload) {
  return fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'follow'
  }).then(function (r) {
    return r.text().then(function (t) {
      try { return JSON.parse(t); }
      catch (e) {
        var m = String(t || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]*>/g, ' ')
          .replace(/\s+/g, ' ').trim().slice(0, 140);
        throw new Error('서버 응답을 읽지 못했습니다' + (m ? ' · ' + m : ''));
      }
    });
  });
}

/* ---------------- 로그인 ---------------- */
function readAuth() {
  try {
    var raw = localStorage.getItem(KEY_AUTH);
    if (!raw) return null;
    var o = JSON.parse(raw);
    if (!o.session || !o.exp || Number(o.exp) < Date.now()) return null;
    return o;
  } catch (e) { return null; }
}

function saveAuth(o) {
  try { localStorage.setItem(KEY_AUTH, JSON.stringify(o)); } catch (e) { }
}

function clearAuth() {
  try { localStorage.removeItem(KEY_AUTH); } catch (e) { }
}

function showLogin(msg) {
  $('app').classList.add('hidden');
  $('login').classList.remove('hidden');
  $('loginMsg').textContent = msg || '';
  var pw = $('pw');
  pw.value = '';
  setTimeout(function () { try { pw.focus(); } catch (e) { } }, 120);
}

function login() {
  var pw = $('pw').value;
  if (!pw) { $('loginMsg').textContent = '비밀번호를 입력해 주세요.'; return; }
  $('btnLogin').disabled = true;
  $('loginMsg').textContent = '확인 중…';
  api({ action: 'login', password: pw }).then(function (r) {
    $('btnLogin').disabled = false;
    if (!r.ok) {
      if (r.error === 'locked') {
        var min = Math.max(1, Math.ceil((Number(r.until) - Date.now()) / 60000));
        $('loginMsg').textContent = '5회 틀려 ' + min + '분 동안 잠겼습니다.';
      } else if (r.error === 'bad_password') {
        $('loginMsg').textContent = '비밀번호가 맞지 않습니다' + (r.left ? ' (' + r.left + '회 남음)' : '') + '.';
      } else {
        $('loginMsg').textContent = '열지 못했습니다: ' + (r.message || r.error || '알 수 없는 오류');
      }
      return;
    }
    state.auth = { session: r.session, exp: r.exp };
    saveAuth(state.auth);
    $('pw').value = '';
    $('loginMsg').textContent = '';
    enterMain();
  }).catch(function (e) {
    $('btnLogin').disabled = false;
    $('loginMsg').textContent = String(e.message || e);
  });
}

function logout() {
  clearAuth();
  state.auth = null;
  EMBED_BLOCK = true;          // v13: 내장 안에서 직접 잠그면 다시 자동 로그인하지 않습니다(새로 열면 다시)
  EMBED_PIN = '';
  showLogin('잠갔습니다.');
}

/* ---------------- v13: 오늘앱 내장(?embed=1) 자동 로그인 -------------
   · 같은 출처(location.origin)의 부모 창(window.parent)이 보낸 gn-embed-auth 메시지만 받습니다.
   · 오늘앱이 admin 권한일 때만 그 비밀번호로 서버 login 을 한 번 시도합니다(코드에 비밀번호 없음).
   · 실패하면 오류 문구·팝업·재시도 없이 기존 로그인 화면만 그대로 보여 줍니다. */
function embedRequest_() {
  try { if (window.parent !== window) window.parent.postMessage({ type: 'gn-embed-auth-request', app: 'approval' }, location.origin); } catch (e) { }
}
function embedWait_() {
  if (!EMBED) return;
  showLogin('');
  $('btnLogin').disabled = true;
  $('loginMsg').textContent = '오늘현황 로그인으로 연결하고 있습니다…';
  embedRequest_();
  clearTimeout(EMBED_TIMER);
  EMBED_TIMER = setTimeout(function () {
    if (!state.auth && !EMBED_BUSY) { $('btnLogin').disabled = false; $('loginMsg').textContent = ''; }
  }, 6000);
  if (EMBED_PIN && !EMBED_TRIED) embedLogin_(EMBED_PIN);
}
function embedLogin_(pin) {
  if (!EMBED || EMBED_BLOCK || EMBED_TRIED || EMBED_BUSY || state.auth) return;
  if (!pin) return;
  EMBED_TRIED = true; EMBED_BUSY = true;
  $('btnLogin').disabled = true;
  $('loginMsg').textContent = '오늘현황 로그인으로 연결하고 있습니다…';
  api({ action: 'login', password: pin }).then(function (r) {
    if (!r || !r.ok) { EMBED_BUSY = false; $('btnLogin').disabled = false; $('loginMsg').textContent = ''; return; }
    /* 관리자 권한 세션일 때만 내장 자동 로그인을 마칩니다 — 다른 권한이면 저장하지 않고 버립니다. */
    return api({ action: 'me', session: r.session }).then(function (m) {
      EMBED_BUSY = false;
      if (!m || !m.ok || m.role !== 'admin') {
        try { clearAuth(); } catch (e0) { }
        $('btnLogin').disabled = false; $('loginMsg').textContent = ''; return;
      }
      clearTimeout(EMBED_TIMER);
      state.auth = { session: r.session, exp: r.exp };
      saveAuth(state.auth);
      $('pw').value = '';
      $('loginMsg').textContent = '';
      enterMain();
    });
  }).catch(function () { EMBED_BUSY = false; $('btnLogin').disabled = false; $('loginMsg').textContent = ''; });
}
function embedApplyAuth_(d) {
  if (EMBED_BLOCK) return;                    // 내장 안에서 [잠금]을 누른 뒤에는 다시 자동 로그인하지 않습니다
  if (d.role !== 'admin') return;             // 관리자 권한일 때만
  EMBED_PIN = String(d.pin || '');
  if (!EMBED_PIN || state.auth) return;       // 이미 유효한 세션이 있으면 그대로
  embedLogin_(EMBED_PIN);
}
function embedListen_() {
  if (!EMBED) return;
  window.addEventListener('message', function (ev) {
    if (ev.origin !== location.origin) return;                              // 같은 출처만
    if (window.parent === window || ev.source !== window.parent) return;   // 부모 창만
    var d = ev.data;
    if (!d || typeof d !== 'object' || d.type !== 'gn-embed-auth') return;
    if (d.app && d.app !== 'approval') return;
    embedApplyAuth_(d);
  });
}
function sessionRoleOf_(sess) {
  var p = String(sess || '').split('.');
  return (p[0] === 'admin' || p[0] === 'general') ? p[0] : '';
}

/* ---------------- 화면 ---------------- */
function enterMain() {
  $('login').classList.add('hidden');
  $('app').classList.remove('hidden');
  paintCache();
  load(true);
}

function paintCache() {
  try {
    var raw = localStorage.getItem(KEY_CACHE);
    if (!raw) return;
    var o = JSON.parse(raw);
    if (o && o.items) applyData(o, true);
  } catch (e) { }
}

function applyData(r, quiet) {
  state.items = r.items || [];
  state.settings = r.settings || {};
  state.counts = r.counts || { 대기: 0, 완료: 0, 전체: state.items.length };
  state.lastTime = r.time || '';
  $('topTime').textContent = (quiet ? '' : '기준 ') + (r.time || '');
  renderSettings();
  renderCounts();
  renderList();
  renderBulkBar();
  refreshEsignDone_();
}

/* v14: 배지 숫자는 서버 합계가 아니라 실제 보이는 목록(대기=completed 제외, 완료=완료 이력) 기준 */
function renderCounts() {
  var w = 0, d = 0;
  state.items.forEach(function (it) {
    if (inTab(it, 'wait')) w++;
    if (inTab(it, 'done')) d++;
  });
  $('cWait').textContent = w;
  $('cDone').textContent = d;
  $('cAll').textContent = state.items.length;
  var br = bridge();
  if (br && br.onPendingCount) {
    try { br.onPendingCount(String(w)); } catch (e) { }
  }
}

function saveCache_() {
  try {
    localStorage.setItem(KEY_CACHE, JSON.stringify({ items: state.items, settings: state.settings, counts: state.counts, time: state.lastTime || '' }));
  } catch (e) { }
}

function drainReload_() {
  if (state.reloadQueued) { state.reloadQueued = false; load(false); }
}

function load(showToast) {
  if (!state.auth) { showLogin(); return; }
  if (state.busy) { state.reloadQueued = true; return; }
  state.busy = true;
  api({ action: 'list', session: state.auth.session }).then(function (r) {
    state.busy = false;
    if (!r.ok) {
      if (r.error === 'unauthorized') { clearAuth(); state.auth = null; showLogin('다시 열어 주세요. (30일이 지났거나 서버가 바뀌었습니다)'); return; }
      toast('불러오지 못했습니다: ' + (r.message || r.error || ''));
      drainReload_();
      return;
    }
    applyData(r);
    saveCache_();
    if (showToast) toast('최신 상태입니다');
    drainReload_();
  }).catch(function (e) {
    state.busy = false;
    toast(String(e.message || e));
    drainReload_();
  });
}

var TOGGLE_ORDER = ['gyeryong_alert', 'health_mail', 'closing_notice', 'contract'];
var TOGGLE_NAME = { gyeryong_alert: '계룡알림', health_mail: '보건소메일', closing_notice: '종료안내문', contract: '계약서' };

function renderSettings() {
  var box = $('toggles');
  box.innerHTML = '';
  TOGGLE_ORDER.forEach(function (code) {
    var s = state.settings[code] || { value: 'OFF' };
    var on = String(s.value || 'OFF').toUpperCase() === 'ON';
    var d = document.createElement('div');
    d.className = 'toggle' + (on ? ' on' : '');
    d.innerHTML = '<span class="tname">' + esc(TOGGLE_NAME[code]) + '</span>' +
      '<button class="switch' + (on ? ' on' : '') + '" data-code="' + code + '" aria-label="' + esc(TOGGLE_NAME[code]) + ' 자동결제"></button>';
    box.appendChild(d);
  });
  Array.prototype.forEach.call(box.querySelectorAll('.switch'), function (b) {
    b.addEventListener('click', function () { toggleSetting(b.getAttribute('data-code'), b); });
  });
}

function toggleSetting(code, btn) {
  if (state.busy) return;
  var cur = (state.settings[code] && String(state.settings[code].value).toUpperCase() === 'ON');
  var next = cur ? 'OFF' : 'ON';
  var label = TOGGLE_NAME[code] || code;
  if (next === 'ON' && !confirm(label + ' 자동결제를 켤까요?\n켜면 ' + label + ' 은(는) 사람 확인 없이 발송됩니다.')) return;
  btn.disabled = true;
  api({ action: 'setSetting', session: state.auth.session, code: code, value: next, by: '결재함' }).then(function (r) {
    btn.disabled = false;
    if (!r.ok) { toast('바꾸지 못했습니다: ' + (r.message || r.error || '')); return; }
    state.settings = r.settings || state.settings;
    renderSettings();
    renderBulkBar();
    toast(label + ' 자동결제 ' + next);
  }).catch(function (e) {
    btn.disabled = false;
    toast(String(e.message || e));
  });
}

function statusChip(s) {
  var cls = s === '대기' ? 'wait' : (s === '예정' ? 'plan' : ((s === '완료' || s === '승인' || s === '발송중' || s === '서명완료' || s === '발송완료') ? 'done' : ((s === '반려' || s === '실패' || s === '취소') ? 'no' : '')));
  return '<span class="chip ' + cls + '">' + esc(s) + '</span>';
}

/* v14: 완료 판정 — 결재큐 상태 + 실제 전자결재 정보(전자서명 완료 signed/esignDone, 발송 sent) */
var CLOSED_STATUS = { '완료': 1, '승인': 1, '발송중': 1, '반려': 1, '실패': 1, '취소': 1 };
function isCompleted(it) {
  if (!it) return false;
  if (CLOSED_STATUS[it.status]) return true;
  return !!(it.signed || it.sent || it.esignDone);
}
function isDoneItem(it) {
  if (!it) return false;
  if (it.status === '완료' || it.status === '승인' || it.status === '발송중') return true;
  return (it.status === '대기' || it.status === '예정') && !!(it.signed || it.sent || it.esignDone);
}
function displayStatus(it) {
  if ((it.status === '대기' || it.status === '예정') && (it.signed || it.esignDone)) return '서명완료';
  if ((it.status === '대기' || it.status === '예정') && it.sent) return '발송완료';
  return it.status;
}
function inTab(it, t) {
  if (t === 'wait') return (it.status === '대기' || it.status === '예정') && !isCompleted(it);
  if (t === 'done') return isDoneItem(it);
  return true;
}
function filtered() {
  return state.items.filter(function (it) { return inTab(it, state.tab); });
}

/* ---------------- v14: 전자서명 앱 실제 완료 여부 경량 확인 ----------------
   · 결재 API 의 signed 는 전자서명 앱 완료(done) 시각이지만, 결재큐 링크 토큰이 바뀐 건은 비어 있을 수 있다.
   · 기본(대기) 목록에 남은 전자서명 대기 건만, 항목의 링크·본문에 있는 토큰으로 전자서명 앱 get 을
     병렬 조회해 실제 status=완료 · done 이면 signed 로 채워 기본 목록에서 자동으로 숨긴다(읽기 전용). */
var ESIGN_TTL = 2 * 60 * 1000;
var esignCache = {};      // token -> { at, res }
var esignInflight = {};   // token -> Promise
function esignTokens_(it) {
  var s = [it.link, it.preview, it.body].join(' ');
  var found = s.match(/[?&]t=([0-9a-f]{12,})/g) || [];
  var out = [], seen = {};
  found.forEach(function (x) {
    var t = String(x).replace(/^[?&]t=/, '');
    if (!seen[t]) { seen[t] = 1; out.push(t); }
  });
  return out;
}
function esignGet_(token) {
  var c = esignCache[token];
  if (c && (Date.now() - c.at) < ESIGN_TTL) return Promise.resolve(c.res);
  if (esignInflight[token]) return esignInflight[token];
  var p = fetch(ESIGN_API, {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'get', token: token }), redirect: 'follow'
  }).then(function (r) { return r.text(); }).then(function (t) {
    var j = null; try { j = JSON.parse(t); } catch (e) { }
    var c0 = (j && j.contract) || {};
    var res = { ok: !!(j && j.ok), status: c0.status || '', done: c0.done || '', name: c0.name || '', type: c0.type || '' };
    esignCache[token] = { at: Date.now(), res: res };
    delete esignInflight[token];
    return res;
  }).catch(function () {
    delete esignInflight[token];
    return { ok: false, status: '', done: '', name: '', type: '' };
  });
  esignInflight[token] = p;
  return p;
}
function refreshEsignDone_() {
  var targets = state.items.filter(function (it) {
    if (it.type !== 'contract' && it.type !== 'closing_notice') return false;
    if (it.status !== '대기' && it.status !== '예정') return false;
    if (isCompleted(it)) return false;
    return esignTokens_(it).length > 0;
  });
  if (!targets.length) return;
  var jobs = [];
  targets.forEach(function (it) {
    esignTokens_(it).forEach(function (tok) { jobs.push(esignGet_(tok)); });
  });
  if (!jobs.length) return;
  Promise.all(jobs).then(function () {
    var changed = false;
    targets.forEach(function (it) {
      if (!state.items.some(function (x) { return x.id === it.id; })) return;
      if (isCompleted(it)) return;
      var toks = esignTokens_(it);
      for (var i = 0; i < toks.length; i++) {
        var c = esignCache[toks[i]] && esignCache[toks[i]].res;
        if (c && c.ok && c.status === '완료' && (!c.name || !it.target || c.name === it.target)) {
          it.signed = c.done || it.signed || '';
          it.esignDone = true;
          changed = true;
          break;
        }
      }
    });
    if (changed) {
      renderCounts();
      renderList();
      renderBulkBar();
      saveCache_();
    }
  });
}

function renderList() {
  var box = $('list');
  var items = filtered();
  box.innerHTML = '';
  $('empty').classList.toggle('hidden', items.length > 0);
  $('empty').textContent = state.tab === 'wait' ? '결재할 건이 없습니다.' : '표시할 건이 없습니다.';
  if (state.tab === 'wait') {
    items = items.slice().sort(function (a, b) {
      var pa = a.status === '예정' ? 0 : 1, pb = b.status === '예정' ? 0 : 1;
      return pa - pb;
    });
  }
  items.forEach(function (it) {
    var card = document.createElement('div');
    card.className = 'card' + (it.status === '예정' ? ' planned' : '') + (it.type === 'health_mail' ? ' mail' : '');
    var sum = it.summary || '';
    var toLine = '';
    if (it.type === 'health_mail') {
      /* 보건소 + 사본(nol2521) 두 주소를 모두 적는다 — 카드만 보고 보건소로만 가는 줄 알고 오해하지 않게 */
      var ccAddr = it.copyTo || 'nol2521@naver.com';
      toLine = '<div class="card-to">' + (it.to
        ? '→ <b>' + esc(it.to) + '</b><span class="cc">, ' + esc(ccAddr) + '(사본)</span>' +
          '<span class="mt">' + (it.branchName ? ' · ' + esc(it.branchName) : '') +
          ' · ' + (it.attachCount ? '첨부 ' + it.attachCount + '개' : '첨부 없음') + '</span>'
        : '→ 발송지 아직 없음(준비 전)') + '</div>';
    }
    card.innerHTML =
      '<div class="card-top">' + statusChip(displayStatus(it)) +
      '<span class="chip">' + esc(it.typeName || it.type) + '</span>' +
      '<span class="card-when">' + esc(shortTime(it.created)) + '</span></div>' +
      '<div class="card-target">' + esc(it.target || '(대상자 없음)') + '</div>' +
      '<div class="card-title">' + esc(it.title || '') + '</div>' +
      toLine +
      (sum ? '<div class="card-sum">' + esc(sum) + '</div>' : '') +
      dtLine(it);
    var pendingNow = (it.status === '대기' || it.status === '예정') && !isCompleted(it);
    if (it.status === '예정' && pendingNow) {
      var note = document.createElement('div');
      note.className = 'plan-note';
      note.textContent = cardReady(it)
        ? '내용·첨부가 준비되었습니다 — 카드체크를 확인한 뒤 승인하면 발송됩니다.'
        : '준비 대기 중 — 실제 준비(영수증 PDF)가 끝나면 내용이 채워지고 승인할 수 있어요.';
      card.appendChild(note);
    }
    var canApprove = pendingNow && (it.status === '대기' || cardReady(it));
    if (pendingNow) {
      var acts = document.createElement('div');
      acts.className = 'card-acts';
      acts.innerHTML = '<button class="soft" data-act="preview">발송문서 미리보기</button>' + (it.status === '예정'
          ? '<button class="danger" data-act="reject">예정 취소</button><button class="soft" data-act="manual">수동 완료</button>' + (canApprove ? '<button class="primary" data-act="approve">승인·발송</button>' : '')
          : '<button class="danger" data-act="reject">반려</button><button class="soft" data-act="manual">수동 완료</button><button class="primary" data-act="approve">승인·발송</button>');
      card.appendChild(acts);
      acts.querySelector('[data-act="preview"]').addEventListener('click', function (e) { e.stopPropagation(); openPreview(it); });
      var apBtn = acts.querySelector('[data-act="approve"]');
      if (apBtn) apBtn.addEventListener('click', function (e) { e.stopPropagation(); doApprove(it); });
      acts.querySelector('[data-act="manual"]').addEventListener('click', function (e) { e.stopPropagation(); doManual(it); });
      acts.querySelector('[data-act="reject"]').addEventListener('click', function (e) { e.stopPropagation(); doReject(it); });
    }
    if (!pendingNow) {
      var pvActs = document.createElement('div');
      pvActs.className = 'card-acts';
      pvActs.innerHTML = '<button class="soft" data-act="preview">발송문서 미리보기</button>';
      pvActs.querySelector('[data-act="preview"]').addEventListener('click', function (e) { e.stopPropagation(); openPreview(it); });
      card.appendChild(pvActs);
    }
    card.addEventListener('click', function () { openModal(it); });
    box.appendChild(card);
  });
}

/* 완료 건의 발송일시·서명일시 — 처리한 때와 서명한 때를 카드에 함께 적는다 */
function dtLine(it) {
  if (!isDoneItem(it)) return '';
  var isDoc = (it.type === 'closing_notice' || it.type === 'contract');
  var sent = it.sent || it.handled || '';
  var parts = [];
  if (sent) parts.push('<span>' + (isDoc || it.type === 'health_mail' ? '발송' : '처리') + ' <b>' + esc(shortTime(sent)) + '</b></span>');
  if (isDoc) parts.push('<span>서명 <b>' + (it.signed ? esc(shortTime(it.signed)) : '—') + '</b></span>');
  if (!parts.length) return '';
  return '<div class="card-dt">' + parts.join('<i>·</i>') + '</div>';
}

function cardReady(it) {
  return !!(it.to && it.body && ((it.attachCount || 0) > 0 || it.attachUrl));
}

function shortTime(s) {
  var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return String(s || '');
  return Number(m[2]) + '/' + Number(m[3]) + ' ' + m[4] + ':' + m[5];
}

/* ---------------- 상세 모달 ---------------- */
function openModal(it) {
  state.detail = it;
  $('mType').textContent = it.typeName || it.type || '';
  $('mTarget').textContent = it.target || '(대상자 없음)';
  $('mStatus').innerHTML = statusChip(displayStatus(it));
  $('mToDt').textContent = it.type === 'health_mail' ? '받는 곳' : (it.type === 'closing_notice' || it.type === 'contract' ? '연락처' : '수신자');
  $('mTo').textContent = (it.to || '—') + (it.branchName ? '  (' + it.branchName + ')' : '');
  var isMail = it.type === 'health_mail';
  $('mCopyDt').classList.toggle('hidden', !isMail);
  $('mCopy').classList.toggle('hidden', !isMail);
  $('mCopy').textContent = isMail ? (it.copyTo || 'nol2521@naver.com') + '  (기록용 사본)' : '';
  $('mTitle').textContent = it.title || '—';
  $('mBody').textContent = it.body ? it.body : (it.status === '예정'
    ? '(아직 준비 전입니다 — 시트 기준 오늘 예정 건입니다. 실제 준비가 끝나면 제목·본문·첨부가 자동으로 채워집니다.)'
    : '(본문이 비어 있습니다)');

  $('mCopyBox').classList.toggle('hidden', !(isMail && it.copyBody));
  $('mCopyBody').textContent = it.copyBody || '';

  var doneish = isDoneItem(it);
  var isDoc = (it.type === 'closing_notice' || it.type === 'contract');
  var showSent = doneish && !!(it.sent || it.handled);
  $('mSentDt').classList.toggle('hidden', !showSent);
  $('mSent').classList.toggle('hidden', !showSent);
  $('mSent').textContent = showSent ? (it.sent || it.handled) : '';
  $('mSignedDt').classList.toggle('hidden', !(doneish && isDoc));
  $('mSigned').classList.toggle('hidden', !(doneish && isDoc));
  $('mSigned').textContent = (doneish && isDoc) ? (it.signed || '— (아직 서명 전)') : '';

  $('mCreated').textContent = it.created || '—';
  $('mHandled').textContent = it.handled || '—';
  $('mMemo').textContent = it.memo || '—';

  renderFiles(it);
  hidePreview();

  var pending = (it.status === '대기' || (it.status === '예정' && cardReady(it))) && !isCompleted(it);
  $('btnApprove').classList.toggle('hidden', !pending);
  $('btnReject').classList.toggle('hidden', !(pending || (it.status === '예정' && !isCompleted(it))));
  $('btnReject').textContent = it.status === '예정' ? '예정 취소' : '반려';
  $('modal').classList.remove('hidden');
}

function renderFiles(it) {
  var files = $('mFiles');
  files.innerHTML = '';
  var list = it.attachList || [];
  if (!list.length && it.attachUrl) list = [{ id: '', name: it.attachName || '첨부 파일', url: it.attachUrl, preview: it.attachUrl }];

  if (list.length) {
    var head = document.createElement('div');
    head.className = 'files-head';
    head.textContent = '첨부파일 ' + list.length + '개';
    files.appendChild(head);
  }
  list.forEach(function (a) {
    var box = document.createElement('div');
    box.className = 'att';
    box.innerHTML = '<div class="att-name">📎 ' + esc(a.name) + '</div>' +
      '<div class="att-btns">' +
      (a.id ? '<button class="ghost" data-preview="' + esc(a.id) + '" data-name="' + esc(a.name) + '">미리보기</button>' : '') +
      '<a class="ghost link" href="' + esc(a.url) + '" target="_blank" rel="noopener">열기</a>' +
      '</div>';
    var btn = box.querySelector('[data-preview]');
    if (btn) btn.addEventListener('click', function () { previewAttach(btn.getAttribute('data-preview'), btn.getAttribute('data-name')); });
    files.appendChild(box);
  });
  if (it.attachName && !list.length) {
    files.insertAdjacentHTML('beforeend', '<div class="att"><div class="att-name">📎 ' + esc(it.attachName) + '</div><div class="att-btns"><span class="miss">파일 없음</span></div></div>');
  }
  if (it.type === 'health_mail' && !list.length) {
    files.insertAdjacentHTML('beforeend', '<div class="miss-note">첨부(자부담영수증 PDF)가 없습니다 — 이 상태로는 발송되지 않습니다.</div>');
  }
  if (it.link) {
    var docLabel = (it.type === 'closing_notice' || it.type === 'contract') ? '✍️ 전자서명 문서 미리보기' : '🔗 원문 열기';
    files.insertAdjacentHTML('beforeend', '<div class="att"><div class="att-name">' + docLabel + '</div>' +
      '<div class="att-btns"><button class="ghost" data-doc-preview="1">미리보기</button>' +
      '<a class="ghost link" href="' + esc(it.link) + '" target="_blank" rel="noopener">새 창에서 열기</a></div></div>');
    var dpBtn = files.querySelector('[data-doc-preview]');
    if (dpBtn) dpBtn.addEventListener('click', function () { previewDoc(it); });
  }
  if (!files.children.length) files.innerHTML = '<div class="card-sum">첨부·문서 링크가 없습니다.</div>';
}

/* ---------------- 첨부 미리보기 (결재 API → pdf.js) ----------------
   2026-12-17: 미리보기에서 바로 인쇄 — [인쇄] 버튼(btnPreviewPrint)이 이 미리보기만 인쇄합니다. */
function printPreview() {
  var pv = $('mPreview');
  if (!pv || pv.classList.contains('hidden')) { toast('먼저 미리보기를 열어 주세요'); return; }
  document.body.classList.add('printing');
  pv.classList.add('printroot');
  try { window.print(); } catch (e) { }
  setTimeout(function () {
    document.body.classList.remove('printing');
    pv.classList.remove('printroot');
  }, 1500);
}

function hidePreview() {
  var box = $('mPreviewBox');
  if (box) box.innerHTML = '';
  if ($('mPreview')) $('mPreview').classList.add('hidden');
}

function b64ToBytes(b64) {
  var bin = atob(b64), n = bin.length, arr = new Uint8Array(n);
  for (var i = 0; i < n; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

function previewAttach(id, name) {
  var box = $('mPreviewBox');
  $('mPreview').classList.remove('hidden');
  $('mPreviewName').textContent = '📎 ' + (name || '첨부');
  box.innerHTML = '<div class="preview-msg">불러오는 중…</div>';
  if (!window.pdfjsLib) {
    box.innerHTML = '<div class="preview-msg">미리보기를 열 수 없습니다. [열기]로 확인해 주세요.</div>';
    return;
  }
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  api({ action: 'getFile', session: state.auth.session, fileId: id }).then(function (r) {
    if (!r.ok || !r.data) throw new Error(r.memo || r.error || '파일을 열지 못했습니다');
    var bytes = b64ToBytes(r.data);
    return pdfjsLib.getDocument({ data: bytes }).promise;
  }).then(function (pdf) {
    box.innerHTML = '';
    var i = 1;
    function next() {
      if (i > pdf.numPages) return;
      pdf.getPage(i).then(function (page) {
        var w = Math.min(box.clientWidth || 320, 640);
        var vp = page.getViewport({ scale: w / page.getViewport({ scale: 1 }).width });
        var cv = document.createElement('canvas');
        cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
          box.appendChild(cv);
          i++;
          next();
        });
      });
    }
    next();
    try { $('mPreview').scrollIntoView({ block: 'nearest' }); } catch (e) { }
  }).catch(function (e) {
    box.innerHTML = '<div class="preview-msg">미리보기를 열지 못했습니다: ' + esc(String(e.message || e)) + '</div>';
  });
}

function closeModal() {
  $('modal').classList.add('hidden');
  hidePreview();
  state.detail = null;
}


/* ---------------- v10: 발송문서 미리보기 · 오전 일괄 발송 (예찬님 지시) ----------------
   · 미리보기: 카드에서 바로 열어 첨부 PDF / 전자서명 문서 / 발송 본문을 결재함 안에서 확인.
   · 일괄 발송: 전자서명(계약서·종료안내문) 대기 건만. 보건소메일은 실제 메일이 나가므로 제외.
     이미 완료된 같은 대상과 선택 내 중복은 빼고, 발송 전 확인 목록을 거쳐 한 건씩 승인하며
     실패하면 그 자리에서 멈춥니다(중복·부분 발송 방지). */
function docKeyOf(it) {
  return [it.type || '', String(it.target || '').trim(), String(it.title || '').trim()].join('|');
}
function autoOn(code) {
  var s = state.settings[code] || {};
  return String(s.value || 'OFF').toUpperCase() === 'ON';
}
function bulkEsignTargets(items) {
  var doneKeys = {}, seen = {}, out = [], excluded = [];
  (items || []).forEach(function (it) {
    if (isDoneItem(it)) doneKeys[docKeyOf(it)] = 1;
  });
  (items || []).forEach(function (it) {
    if (it.status !== '대기') return;
    if (isCompleted(it)) return;       // v14: 전자서명 완료(signed)·발송완료 건은 일괄 발송 대상에서 제외
    if (it.type !== 'closing_notice' && it.type !== 'contract') return;
    var k = docKeyOf(it);
    if (doneKeys[k]) { excluded.push({ it: it, why: '이미 발송·완료된 같은 대상' }); return; }
    if (seen[k]) { excluded.push({ it: it, why: '중복 대기 건' }); return; }
    if (!autoOn(it.type)) { excluded.push({ it: it, why: '수동 모드(자동결제 OFF) — 직접 확인 후 개별 승인' }); return; }
    seen[k] = 1;
    out.push(it);
  });
  return { targets: out, excluded: excluded };
}
function previewDoc(it) {
  var box = $('mPreviewBox');
  $('mPreview').classList.remove('hidden');
  $('mPreviewName').textContent = '발송문서 미리보기 · ' + (it.target || it.title || '');
  var list = it.attachList || [];
  var first = list.filter(function (a) { return a.id; })[0];
  if (first) { previewAttach(first.id, first.name); return; }
  if (it.link) {
    box.innerHTML = '<iframe class="doc-frame" src="' + esc(it.link) + '" title="발송문서 미리보기"></iframe>' +
      '<div class="preview-msg">화면이 비어 보이면 <a href="' + esc(it.link) + '" target="_blank" rel="noopener">새 창에서 열기</a>로 확인해 주세요.</div>';
  } else {
    box.innerHTML = '<pre class="mail-body">' + esc(
      (it.title ? '제목: ' + it.title + '\n' : '') +
      (it.to ? '받는 곳: ' + it.to + '\n' : '') + '\n' +
      (it.body || it.summary || '(본문이 비어 있습니다)')) + '</pre>' +
      (list.length ? '<div class="preview-msg">첨부: ' + esc(list.map(function (a) { return a.name; }).join(', ')) + '</div>' : '');
  }
  try { $('mPreview').scrollIntoView({ block: 'nearest' }); } catch (e) { }
}
function openPreview(it) {
  openModal(it);
  previewDoc(it);
}
function bulkApproveEsign() {
  if (state.bulkBusy || state.busy) return;
  var r = bulkEsignTargets(state.items);
  if (!r.targets.length) {
    toast('자동결제 ON인 전자서명 대기 건이 없습니다. 수동 모드 건은 미리보기로 확인한 뒤 개별 승인해 주세요.');
    return;
  }
  var msg = '전자서명 대기 ' + r.targets.length + '건을 일괄 승인·발송 표시합니다.\n\n' +
    r.targets.map(function (it) { return '· ' + (it.target || '') + ' (' + (it.typeName || it.type) + ')'; }).join('\n') +
    (r.excluded.length ? '\n\n제외 ' + r.excluded.length + '건: ' +
      r.excluded.map(function (x) { return (x.it.target || '') + '(' + x.why + ')'; }).join(', ') : '') +
    '\n\n보건소메일은 포함되지 않습니다. 안내문자는 전자서명 앱 일괄 발송으로 보내 주세요.\n진행할까요?';
  if (!confirm(msg)) return;
  state.bulkBusy = true;
  renderBulkBar();
  var i = 0, ok = 0;
  function next() {
    if (i >= r.targets.length) {
      state.bulkBusy = false;
      toast('일괄 발송 완료 · ' + ok + '건 발송 표시');
      load(false);
      return;
    }
    var it = r.targets[i];
    api({ action: 'approve', session: state.auth.session, id: it.id }).then(function (res) {
      if (!res.ok) {
        state.bulkBusy = false;
        toast('일괄 발송 중단 · ' + ok + '건 완료 후 실패: ' + (it.target || '') + ' ' + (res.memo || res.error || ''));
        load(false);
        return;
      }
      ok++; i++; next();
    }).catch(function (e) {
      state.bulkBusy = false;
      toast('일괄 발송 중단 · ' + ok + '건 완료 후 오류: ' + String(e.message || e));
      load(false);
    });
  }
  next();
}
function renderBulkBar() {
  var bar = $('bulkBar');
  if (!bar) return;
  var r = bulkEsignTargets(state.items);
  var show = state.tab === 'wait' && (r.targets.length || r.excluded.length);
  bar.classList.toggle('hidden', !show);
  if (!show) return;
  var manual = r.excluded.filter(function (x) { return x.why.indexOf('수동 모드') === 0; }).length;
  $('bulkInfo').textContent = '전자서명 대기열 · 자동결제 ON ' + r.targets.length + '건' +
    (manual ? ' · 수동 확인 ' + manual + '건(개별 승인)' : '') +
    (r.excluded.length - manual ? ' · 중복 제외 ' + (r.excluded.length - manual) + '건' : '');
  var btn = $('btnBulk');
  btn.disabled = !!state.bulkBusy || !r.targets.length;
  btn.textContent = state.bulkBusy ? '일괄 발송 중…' : (r.targets.length ? '자동결제 ON 건 일괄 발송' : '수동 모드 · 대기열 확인');
}

/* ---------------- 승인 / 반려 ---------------- */
function nowStr_() {
  var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
function findItem_(id) {
  for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return { i: i, it: state.items[i] };
  return null;
}
function afterLocalChange_(cur) {
  if (state.detail && cur && state.detail.id === cur.id) state.detail = cur;
  renderCounts();
  renderList();
  renderBulkBar();
  saveCache_();
}
function applyLocalStatus_(it, status, patch) {
  var f = findItem_(it && it.id);
  var cur = f ? f.it : it;
  if (!cur) return;
  if (status) cur.status = status;
  if (patch) for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) cur[k] = patch[k];
  afterLocalChange_(cur);
}
function applyLocalItem_(oldIt, newIt) {
  if (!newIt || !newIt.id) return false;
  var f = findItem_(newIt.id);
  if (f) state.items[f.i] = newIt; else state.items.unshift(newIt);
  afterLocalChange_(newIt);
  return true;
}
function doApprove(it) {
  if (it.status === '예정' && !cardReady(it)) { toast('아직 준비 전인 예정 건입니다. 준비가 끝나면 승인할 수 있어요.'); return; }
  var msg;
  if (it.type === 'health_mail') {
    msg = '보건소로 메일을 실제로 보냅니다.\n\n발송지: ' + (it.to || '(발송지 없음)') +
      (it.branchName ? ' (' + it.branchName + ')' : '') +
      '\n제목: ' + it.title +
      '\n첨부: ' + ((it.attachList && it.attachList.length) ? it.attachList.map(function (a) { return a.name; }).join(', ') : '없음') +
      '\n사본: ' + (it.copyTo || 'nol2521@naver.com') +
      '\n\n보낼까요?';
  } else if (it.type === 'closing_notice' || it.type === 'contract') {
    msg = (it.typeName || '전자서명') + ' 문서를 전자서명 앱에서 [발송]으로 표시합니다.\n\n대상자: ' + it.target + '\n\n진행할까요?';
  } else if (it.type === 'gyeryong_alert') {
    msg = '계룡시청 재등록을 승인합니다.\n\n제목: ' + it.title + '\n\n앱에서 재등록 화면이 열립니다.';
  } else {
    msg = '승인할까요?';
  }
  if (!confirm(msg)) return;

  var br = bridge();
  if (it.type === 'gyeryong_alert' && !br) {
    if (!confirm('앱 밖(브라우저)에서 열려 있어 재등록 화면을 자동으로 열 수 없습니다.\n상태만 승인으로 바꿀까요?')) return;
  }

  busyApprove(true);
  api({ action: 'approve', session: state.auth.session, id: it.id }).then(function (r) {
    busyApprove(false);
    if (!r.ok) {
      toast('발송하지 못했습니다: ' + (r.memo || r.error || ''));
      load(false);
      return;
    }
    var item = r.item || it;
    if (it.type === 'gyeryong_alert' && br && br.openReRegister) {
      try { br.openReRegister(it.id, it.title || '', it.body || ''); } catch (e) { }
      toast('승인했습니다. 재등록 화면을 엽니다.');
    } else if (it.type === 'health_mail') {
      toast('메일을 보냈습니다.');
    } else if (it.type === 'closing_notice' || it.type === 'contract') {
      toast('발송으로 표시했습니다. 안내문자는 전자서명 앱에서 보내세요.');
    } else {
      toast('승인했습니다.');
    }
    /* v14: 서버 목록을 기다리지 않고 응답 즉시 기본 목록에서 사라지게 한다 */
    if (!(r.item && r.item.id && r.item.status && applyLocalItem_(it, r.item))) {
      applyLocalStatus_(it, it.type === 'health_mail' ? '완료' : '승인', { handled: nowStr_() });
    }
    closeModal();
    load(false);
  }).catch(function (e) {
    busyApprove(false);
    toast(String(e.message || e));
  });
}

function busyApprove(on) {
  $('btnApprove').disabled = on;
  $('btnReject').disabled = on;
  $('btnApprove').textContent = on ? '처리 중…' : '승인·발송';
}

/* 카톡·메일 등으로 직접 처리한 건 — 아무것도 보내지 않고 `완료`로 기록만 한다 */
function doManual(it) {
  var msg = '카톡·메일로 직접 처리한 건으로 [완료] 기록할까요?\n\n' +
    '대상자: ' + (it.target || '-') + '\n제목: ' + (it.title || '-') +
    '\n\n이 버튼은 아무것도 보내지 않고 결재함 기록만 완료로 바꿉니다.';
  if (!confirm(msg)) return;
  var reason = prompt('처리 방법을 적어 주세요(비워도 됩니다). 예: 카톡으로 직접 발송', '');
  if (reason === null) return;
  api({ action: 'manual', session: state.auth.session, id: it.id, reason: reason }).then(function (r) {
    if (!r.ok) {
      toast('수동 완료로 바꾸지 못했습니다: ' + (r.memo || r.error || ''));
      load(false);
      return;
    }
    if (!(r.item && r.item.id && r.item.status && applyLocalItem_(it, r.item))) {
      applyLocalStatus_(it, '완료', { handled: nowStr_() });
    }
    toast('수동 완료로 기록했습니다.');
    closeModal();
    load(false);
  }).catch(function (e) { toast(String(e.message || e)); });
}

function doReject(it) {
  var planned = it.status === '예정';
  var reason = prompt(planned ? '이 예정 건을 취소할까요? 사유를 적어 주세요(비워도 됩니다).'
                              : '반려 사유를 적어 주세요(비워도 됩니다).', '');
  if (reason === null) return;
  api({ action: 'reject', session: state.auth.session, id: it.id, reason: reason }).then(function (r) {
    if (!r.ok) { toast((planned ? '취소하지 못했습니다: ' : '반려하지 못했습니다: ') + (r.memo || r.error || '')); return; }
    if (!(r.item && r.item.id && r.item.status && applyLocalItem_(it, r.item))) {
      applyLocalStatus_(it, planned ? '취소' : '반려', { handled: nowStr_() });
    }
    toast(planned ? '예정을 취소했습니다.' : '반려했습니다.');
    closeModal();
    load(false);
  }).catch(function (e) { toast(String(e.message || e)); });
}

function syncEsign() {
  if (state.busy) return;
  if (!confirm('전자서명 앱의 [대기] 문서(종료안내문·계약서)를 결재함으로 가져옵니다.\n가져올까요?')) return;
  state.busy = true;
  toast('전자서명 앱에서 가져오는 중…');
  api({ action: 'syncEsignPending', session: state.auth.session }).then(function (r) {
    state.busy = false;
    if (!r.ok) { toast('가져오지 못했습니다: ' + (r.memo || r.error || '')); return; }
    toast(r.count ? '새 결재 건 ' + r.count + '개를 가져왔습니다.' : '가져올 새 대기 건이 없습니다.');
    load(false);
  }).catch(function (e) { state.busy = false; toast(String(e.message || e)); });
}

/* ---------------- 연결 ---------------- */
document.addEventListener('DOMContentLoaded', function () {
  $('btnLogin').addEventListener('click', login);
  $('pw').addEventListener('keydown', function (e) { if (e.key === 'Enter') login(); });
  $('btnReload').addEventListener('click', function () { load(true); });
  $('btnSync').addEventListener('click', syncEsign);
  $('btnBulk').addEventListener('click', bulkApproveEsign);
  $('btnLogout').addEventListener('click', logout);
  $('btnClose').addEventListener('click', closeModal);
  $('btnPreviewClose').addEventListener('click', hidePreview);
$('btnPreviewPrint').addEventListener('click', printPreview);   // 2026-12-17: 미리보기 인쇄
  $('btnApprove').addEventListener('click', function () { if (state.detail) doApprove(state.detail); });
  $('btnReject').addEventListener('click', function () { if (state.detail) doReject(state.detail); });
  $('modal').addEventListener('click', function (e) { if (e.target === $('modal')) closeModal(); });
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    b.addEventListener('click', function () {
      Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      state.tab = b.getAttribute('data-tab');
      renderList();
      renderBulkBar();
    });
  });

  if (EMBED) embedListen_();
  state.auth = readAuth();
  if (state.auth) {
    api({ action: 'me', session: state.auth.session }).then(function (r) {
      if (r.ok && (!EMBED || r.role === 'admin')) enterMain();
      else if (r.ok) { clearAuth(); state.auth = null; embedWait_(); }   // v13: 내장은 관리자 세션만 사용
      else { clearAuth(); state.auth = null; if (EMBED) embedWait_(); else showLogin(''); }
    }).catch(function () {
      // 서버에 잠깐 못 붙어도 저장한 화면부터 보여 준다.
      if (EMBED && sessionRoleOf_(state.auth && state.auth.session) !== 'admin') { clearAuth(); state.auth = null; embedWait_(); return; }
      enterMain();
    });
  } else if (EMBED) {
    embedWait_();
  } else {
    showLogin('');
  }
});
