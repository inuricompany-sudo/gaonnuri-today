/* 태국어 첫걸음 — 앱 로직 (SM-2 망각곡선 · 퀴즈 · 음성) */
(function () {
  'use strict';

  var DATA = window.THAI_DATA;
  var UNITS = DATA.units;
  var ITEMS = {};
  UNITS.forEach(function (u) {
    u.items.forEach(function (it) { it.unitId = u.id; ITEMS[it.id] = it; });
  });

  /* ---------- 유틸 ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function chunk(a, n) {
    var out = [];
    for (var i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
    return out;
  }
  function unitById(id) {
    for (var i = 0; i < UNITS.length; i++) if (UNITS[i].id === id) return UNITS[i];
    return null;
  }
  function unitVar(color) { return 'u-' + color; }

  /* ---------- 저장 ---------- */
  var KEY = 'thai_learner_v1';
  function blank() {
    return {
      version: 1, gender: 'male', sound: true, xp: 0, hearts: 5,
      days: [], items: {}, units: {}, sessions: 0, lastActive: null
    };
  }
  var state = loadState();
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      var o = JSON.parse(raw);
      var b = blank();
      for (var k in b) if (o[k] === undefined) o[k] = b[k];
      return o;
    } catch (e) { return blank(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { }
    updateChrome();
  }

  /* ---------- SM-2 (에빙하우스 망각곡선) ---------- */
  var LADDER_DAYS = [10 / 1440, 1, 3, 7, 14, 30];      // 10분 → 1일 → 3일 → 7일 → 14일 → 30일
  var LADDER_LABEL = ['10분', '1일', '3일', '7일', '14일', '30일'];
  var LN = Math.log(10 / 9);                            // 다음 복습 시점에 보존율 90%

  function blankItem() {
    return { reps: 0, intervalDays: 0, ef: 2.5, nextReviewAt: 0, lastReviewAt: 0, seen: 0, correct: 0, wrong: 0, history: [] };
  }
  function itemState(id) { return state.items[id] || null; }

  function gradeSession(id, q) {
    if (!L) return grade(id, q);
    if (!L.graded) L.graded = {};
    if (q < 3) { L.graded[id] = 1; return grade(id, q); }   // 틀리면 항상 초기화
    if (L.graded[id]) return null;                           // 한 레슨에서 한 번만 간격을 늘린다
    L.graded[id] = 1;
    return grade(id, q);
  }

  function grade(id, q) {
    if (!state.items[id]) state.items[id] = blankItem();
    var it = state.items[id];
    if (q >= 3) {
      it.reps += 1;
      var iv;
      if (it.reps === 1) iv = LADDER_DAYS[0];
      else if (it.reps <= LADDER_DAYS.length) iv = LADDER_DAYS[it.reps - 1] * (it.ef / 2.5);
      else iv = Math.max(it.intervalDays, 1) * it.ef;
      it.intervalDays = iv;
      it.ef = Math.min(3.0, Math.max(1.3, it.ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))));
      it.correct += 1;
    } else {
      it.reps = 0;
      it.intervalDays = LADDER_DAYS[0];
      it.ef = Math.max(1.3, it.ef - 0.2);
      it.wrong += 1;
    }
    it.seen += 1;
    it.lastReviewAt = Date.now();
    it.nextReviewAt = Date.now() + it.intervalDays * 86400000;
    it.history.push({ at: Date.now(), q: q, iv: it.intervalDays });
    if (it.history.length > 60) it.history.shift();
    state.lastActive = Date.now();
    save();
    return it;
  }

  // 안정성 S(일). 다음 복습 시점에 보존율이 약 90%가 되도록 잡는다.
  function stability(it) {
    return Math.max(it.intervalDays || 0, 1 / 1440) / LN;
  }
  // 기억 보존율 = exp(-t/S)
  function retention(it, now) {
    if (!it || !it.lastReviewAt) return 0;
    var t = ((now || Date.now()) - it.lastReviewAt) / 86400000;
    if (t <= 0) return 1;
    return Math.exp(-t / stability(it));
  }
  function isDue(it, now) {
    if (!it) return false;
    return it.nextReviewAt <= (now || Date.now());
  }
  function dueItems() {
    var now = Date.now();
    return Object.keys(state.items)
      .filter(function (id) { return ITEMS[id] && isDue(state.items[id], now); })
      .sort(function (a, b) { return retention(state.items[a], now) - retention(state.items[b], now); });
  }
  function nextLabel(it) {
    if (!it || !it.nextReviewAt) return '-';
    var ms = it.nextReviewAt - Date.now();
    if (ms <= 0) return '지금 복습';
    var m = ms / 60000;
    if (m < 1) return '1분 이내';
    if (m < 60) return Math.round(m) + '분 후';
    var h = m / 60;
    if (h < 24) return Math.round(h) + '시간 후';
    var d = h / 24;
    if (d < 31) return Math.round(d) + '일 후';
    return Math.round(d / 30) + '개월 후';
  }

  /* ---------- 연속 학습 ---------- */
  function dayKey(d) {
    d = d || new Date();
    var y = d.getFullYear(), m = d.getMonth() + 1, dd = d.getDate();
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
  }
  function addToday() {
    var k = dayKey();
    if (state.days.indexOf(k) < 0) state.days.push(k);
  }
  function streak() {
    if (!state.days.length) return 0;
    var set = {};
    state.days.forEach(function (d) { set[d] = 1; });
    var d = new Date();
    if (!set[dayKey(d)]) d.setDate(d.getDate() - 1);   // 오늘 아직 안 했으면 어제까지 센다
    var n = 0;
    while (set[dayKey(d)]) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }

  /* ---------- 효과음 (Web Audio) ---------- */
  var actx = null;
  function audioCtx() {
    if (actx) { if (actx.state === 'suspended') actx.resume(); return actx; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { actx = new AC(); } catch (e) { actx = null; }
    return actx;
  }
  function note(freq, t0, dur, type, vol) {
    var c = audioCtx(); if (!c) return;
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.16, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function sfx(kind) {
    if (!state.sound) return;
    var c = audioCtx(); if (!c) return;
    var t = c.currentTime;
    if (kind === 'correct') {
      [660, 880, 1320].forEach(function (f, i) { note(f, t + i * 0.06, 0.16, 'sine', 0.14); });
    } else if (kind === 'wrong') {
      note(233, t, 0.16, 'sawtooth', 0.09);
      note(175, t + 0.12, 0.24, 'sawtooth', 0.09);
    } else if (kind === 'match') {
      note(880, t, 0.1, 'triangle', 0.12);
      note(1320, t + 0.07, 0.14, 'triangle', 0.1);
    } else if (kind === 'levelup') {
      [523, 659, 784, 1047].forEach(function (f, i) { note(f, t + i * 0.1, 0.3, 'triangle', 0.13); });
    } else if (kind === 'tap') {
      note(520, t, 0.05, 'sine', 0.05);
    }
  }

  /* ---------- 태국어 음성: 내장 mp3 우선 → 실패 시 기기 TTS ---------- */
  var AUDIO_BASE = 'audio/';
  var voices = [];
  var warnedVoice = false;
  var curAudio = null;

  function loadVoices() {
    try { voices = window.speechSynthesis ? (window.speechSynthesis.getVoices() || []) : []; } catch (e) { voices = []; }
  }
  function thaiVoice() {
    for (var i = 0; i < voices.length; i++) if (/^th([-_]|$)/i.test(voices[i].lang)) return voices[i];
    for (var j = 0; j < voices.length; j++) if (/thai|ไทย/i.test(voices[j].name)) return voices[j];
    return null;
  }
  // w = 단어, s = 예문 · 성별(남 m / 여 f)에 맞는 성우 파일
  function audioPath(kind, id, gender) {
    return AUDIO_BASE + (kind === 's' ? 's' : 'w') + '/' + id + '_' + (gender === 'female' ? 'f' : 'm') + '.mp3';
  }
  // 실제 mp3 재생 (모바일 자동재생 차단 시 reject → 호출한 쪽이 TTS로 폴백)
  function playFile(url, rate) {
    return new Promise(function (resolve, reject) {
      var a;
      try {
        if (curAudio) { try { curAudio.pause(); } catch (e) { } curAudio = null; }
        a = new Audio();
        a.preload = 'auto';
        a.src = url;
        curAudio = a;
        try { a.playbackRate = rate || 1; } catch (e) { }
        var settled = false;
        a.onerror = function () { if (!settled) { settled = true; reject(new Error('audio_error')); } };
        var p = a.play();
        if (p && typeof p.then === 'function') {
          p.then(function () { if (!settled) { settled = true; resolve(a); } })
            .catch(function (err) { if (!settled) { settled = true; reject(err); } });
        } else { settled = true; resolve(a); }
      } catch (e) { reject(e); }
    });
  }
  function ttsSpeak(text, rate) {
    var synth = window.speechSynthesis;
    if (!synth) return;
    try {
      synth.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'th-TH';
      u.rate = rate || 1;
      u.pitch = state.gender === 'female' ? 1.12 : 0.95;
      var v = thaiVoice();
      if (v) u.voice = v;
      synth.speak(u);
      if (!v && !warnedVoice) {
        warnedVoice = true;
        toast('기기 음성 대신 앱에 담긴 태국어 발음으로 들려드려요.');
      }
    } catch (e) { }
  }
  // speak(태국어, 속도, {id, kind}) — id가 있으면 실제 원어민 mp3
  function speak(text, rate, opts) {
    opts = opts || {};
    if (!opts.id) { ttsSpeak(text, rate); return; }
    playFile(audioPath(opts.kind || 'w', opts.id, state.gender), rate).catch(function () {
      ttsSpeak(text, rate);
    });
  }

  /* ---------- 공통 UI ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  function renderTopbar() {
    var tb = $('#topbar');
    if (!tb) return;
    tb.innerHTML =
      '<div class="brand"><img class="brand-ic" src="icon.svg" alt="">태국어</div>' +
      '<button class="chip streak" id="chipStreak" title="연속 학습">🔥 <b>' + streak() + '</b></button>' +
      '<button class="chip xp" title="경험치">⚡ <b>' + state.xp + '</b></button>' +
      '<button class="chip hearts" id="chipHearts" title="하트">❤️ <b>' + state.hearts + '</b></button>';
    var s = $('#chipStreak');
    if (s) s.onclick = function () { toast(streak() ? '연속 학습 ' + streak() + '일째예요!' : '오늘 첫 레슨을 시작해 보세요.'); };
    var h = $('#chipHearts');
    if (h) h.onclick = function () { toast('하트 ' + state.hearts + '/5 · 틀리면 하나씩 줄어요.'); };
  }
  function updateChrome() {
    var s = $('#chipStreak b'), x = $('#chipXp b, .chip.xp b'), h = $('#chipHearts b');
    if (s) s.textContent = streak();
    if (x) x.textContent = state.xp;
    if (h) h.textContent = state.hearts;
  }

  var TAB = 'learn';
  function renderTabbar() {
    var tb = $('#tabbar');
    if (!tb) return;
    tb.innerHTML =
      tabBtn('learn', '🗺️', '학습') +
      tabBtn('review', '🧠', '복습·기억력') +
      tabBtn('me', '⚙️', '설정');
    $$('button', tb).forEach(function (b) {
      b.onclick = function () { if (!document.body.classList.contains('in-lesson')) route(b.dataset.tab); };
    });
  }
  function tabBtn(id, ic, label) {
    return '<button data-tab="' + id + '" class="' + (TAB === id ? 'on' : '') + '"><span class="ic">' + ic + '</span>' + label + '</button>';
  }

  function route(tab) {
    TAB = tab;
    $$('#tabbar button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
    if (tab === 'learn') renderHome();
    else if (tab === 'review') renderReview();
    else renderSettings();
    window.scrollTo(0, 0);
  }

  /* ---------- 홈 ---------- */
  function studiedCount(list) {
    return list.filter(function (id) { return state.items[id] && state.items[id].seen > 0; }).length;
  }

  function renderHome() {
    var due = dueItems();
    var learned = Object.keys(state.items).filter(function (id) { return ITEMS[id] && state.items[id].seen > 0; });
    var minRet = 1;
    due.forEach(function (id) { minRet = Math.min(minRet, retention(state.items[id])); });
    var urgent = due.length >= 3 || (due.length > 0 && minRet < 0.65);

    var banner;
    if (due.length) {
      banner = '<button class="review-banner' + (urgent ? ' urgent' : '') + '" id="bannerBtn">' +
        '<div class="rb-icon">🧠</div>' +
        '<div class="rb-text"><b>망각곡선 복습하기</b><span>복습 도래 ' + due.length + '개 · 가장 낮은 기억력 ' + Math.round(minRet * 100) + '%</span></div>' +
        '<div class="rb-go">시작</div></button>';
    } else if (learned.length) {
      banner = '<button class="review-banner" id="bannerBtn">' +
        '<div class="rb-icon">🌱</div>' +
        '<div class="rb-text"><b>망각곡선 복습하기</b><span>지금은 복습할 단어가 없어요 · 기억이 잘 유지되고 있어요</span></div>' +
        '<div class="rb-go">보기</div></button>';
    } else {
      banner = '<button class="review-banner" id="bannerBtn">' +
        '<div class="rb-icon">🚀</div>' +
        '<div class="rb-text"><b>망각곡선 복습하기</b><span>아직 배운 단어가 없어요 · Unit 1부터 시작해 볼까요?</span></div>' +
        '<div class="rb-go">시작</div></button>';
    }

    var avgRet = learned.length ? Math.round(learned.reduce(function (s, id) { return s + retention(state.items[id]); }, 0) / learned.length * 100) : 0;

    var html = '<div class="home">' +
      '<div class="hero"><h1>안녕하세요 👋</h1><p>오늘도 태국어 한 조각 — 망각곡선이 잊을 때 맞춰 다시 물어봐요.</p></div>' +
      banner +
      '<div class="stat-row">' +
      '<div class="stat"><b>' + streak() + '</b><span>연속 학습(일)</span></div>' +
      '<div class="stat"><b>' + state.xp + '</b><span>XP</span></div>' +
      '<div class="stat"><b>' + learned.length + '/' + Object.keys(ITEMS).length + '</b><span>배운 표현</span></div>' +
      '</div>' +
      '<div class="section-title"><h2>학습 경로</h2><small>평균 기억력 ' + avgRet + '%</small></div>';

    UNITS.forEach(function (u) {
      var learnedU = studiedCount(u.items.map(function (i) { return i.id; }));
      var pct = Math.round(learnedU / u.items.length * 100);
      html += '<section class="unit" data-unit="' + u.id + '">' +
        '<div class="unit-head ' + unitVar(u.color) + '">' +
        '<div class="u-top"><span>' + u.icon + '</span> UNIT ' + u.order + '</div>' +
        '<h3>' + esc(u.title) + '</h3>' +
        '<div class="u-sub">' + esc(u.subtitle) + '</div>' +
        '<div class="u-goal">' + esc(u.goal) + '</div>' +
        '<div class="u-bar"><i style="width:' + pct + '%"></i></div>' +
        '</div>' +
        '<div class="path">';

      var ids = u.items.map(function (i) { return i.id; });
      var done = studiedCount(ids) === ids.length;
      var started = studiedCount(ids) > 0;
      html += '<button class="node' + (done ? ' done' : '') + '" data-unit="' + u.id + '" aria-label="' + esc(u.title) + '">' +
        (done ? '★' : (started ? '✎' : '▶')) +
        '<span class="badge">' + u.order + '</span></button>';
      html += '<div class="node-label">레슨 ' + u.order + ' · ' + u.items.length + '개 표현</div>';

      html += '</div>' +
        '<div class="unit-foot"><button data-review-unit="' + u.id + '">이 유닛 단어 복습</button></div>' +
        '</section>';
    });

    html += '<p class="legend">하트는 틀릴 때 하나씩 줄어요 · 학습 기록은 이 기기에 자동 저장돼요</p></div>';

    $('#view').innerHTML = html;

    $('#bannerBtn').onclick = function () {
      if (due.length) startReview();
      else if (learned.length) route('review');
      else startLesson('unit', UNITS[0].id, UNITS[0].items);
    };
    $$('.node').forEach(function (n) {
      n.onclick = function () {
        var u = unitById(n.dataset.unit);
        startLesson('unit', u.id, u.items);
      };
    });
    $$('[data-review-unit]').forEach(function (b) {
      b.onclick = function () {
        var u = unitById(b.dataset.reviewUnit);
        var known = u.items.filter(function (i) { return state.items[i.id] && state.items[i.id].seen; });
        if (!known.length) { toast('이 유닛을 먼저 학습하면 복습할 수 있어요.'); return; }
        startLesson('review', u.id, known);
      };
    });
  }

  /* ---------- 복습·기억력 탭 ---------- */
  function renderReview() {
    var now = Date.now();
    var ids = Object.keys(state.items).filter(function (id) { return ITEMS[id] && state.items[id].seen > 0; });
    var due = dueItems();

    if (!ids.length) {
      $('#view').innerHTML =
        '<div class="section-title"><h2>복습·기억력</h2><small>SM-2 간격 반복</small></div>' +
        '<div class="empty">아직 배운 표현이 없어요.<br>유닛을 하나 마치면 이곳에서 단어별 <b>기억 보존율</b>과 <b>다음 복습 시각</b>을 볼 수 있어요.</div>' +
        '<div class="legend">망각곡선: 10분 → 1일 → 3일 → 7일 → 14일 → 30일 간격으로 다시 물어봐요.<br>맞히면 간격이 늘고, 틀리면 10분으로 되돌아가요.</div>';
      return;
    }

    var avg = ids.reduce(function (s, id) { return s + retention(state.items[id], now); }, 0) / ids.length * 100;
    ids.sort(function (a, b) { return retention(state.items[a], now) - retention(state.items[b], now); });

    var html = '<div class="section-title"><h2>복습·기억력</h2><small>SM-2 간격 반복</small></div>' +
      '<div class="review-summary">' +
      '<h2>평균 기억 보존율 ' + Math.round(avg) + '%</h2>' +
      '<div class="ret-big"><b>' + Math.round(avg) + '</b><span>% · 배운 표현 ' + ids.length + '개</span></div>' +
      '<p>' + (due.length
        ? '지금 복습할 표현이 <b>' + due.length + '개</b> 있어요. 기억력이 낮은 것부터 다시 물어볼게요.'
        : '지금은 복습할 표현이 없어요. 정해진 시각이 되면 홈 배너와 여기에서 알려 드릴게요.') + '</p>' +
      '<button class="btn wide' + (due.length ? '' : ' ghost') + '" id="reviewStart"' + (due.length ? '' : ' disabled') + '>' +
      (due.length ? '🧠 복습 시작 (' + due.length + ')' : '복습할 표현이 없어요') + '</button>' +
      '</div>';

    ids.forEach(function (id) {
      var it = ITEMS[id], st = state.items[id];
      var r = retention(st, now);
      var pct = Math.round(r * 100);
      var cls = pct < 60 ? 'low' : (pct < 85 ? 'mid' : '');
      var step = Math.min(st.reps, LADDER_LABEL.length);
      html += '<div class="mem-item">' +
        '<div class="mem-top"><span class="th">' + esc(it.th) + '</span><span class="ko">' + esc(it.meaning) + '</span>' +
        '<span class="pct ' + cls + '">' + pct + '%</span></div>' +
        '<div class="retbar"><i class="' + cls + '" style="width:' + pct + '%"></i></div>' +
        '<div class="mem-meta"><span>반복 ' + st.reps + '회 · 간격 ' + intervalLabel(st) + ' · EF ' + st.ef.toFixed(2) + '</span>' +
        '<span class="mem-next' + (isDue(st, now) ? ' due' : '') + '">' + nextLabel(st) + '</span></div>' +
        '<div class="ladder">' +
        LADDER_LABEL.map(function (l, i) {
          var c = i < step ? 'on' : (i === step ? 'next' : '');
          return '<span class="' + c + '">' + l + '</span>';
        }).join('') +
        '</div></div>';
    });

    html += '<div class="legend">보존율 = exp(−경과시간 / 안정성) · 다음 복습 시점에 90%가 되도록 간격을 잡아요.<br>틀린 표현은 간격이 10분으로 초기화되고 EF(난이도)도 낮아져요.</div>';

    $('#view').innerHTML = html;
    var btn = $('#reviewStart');
    if (btn && due.length) btn.onclick = function () { startReview(); };
  }

  function intervalLabel(st) {
    if (!st.intervalDays) return '-';
    var d = st.intervalDays;
    if (d < 1 / 24) return Math.round(d * 1440) + '분';
    if (d < 1) return Math.round(d * 24) + '시간';
    return (Math.round(d * 10) / 10) + '일';
  }

  /* ---------- 설정 ---------- */
  function renderSettings() {
    var learned = Object.keys(state.items).filter(function (id) { return ITEMS[id] && state.items[id].seen; }).length;
    var html = '<div class="section-title"><h2>설정</h2><small>이 기기에만 저장돼요</small></div>' +
      '<div class="panel">' +
      '<div class="row"><div class="lbl"><b>화자 (말끝 인사)</b><span>남성 ครับ · 여성 ค่ะ — 예문과 팁에 반영돼요</span></div>' +
      '<div class="seg" id="genderSeg"><button data-g="male" class="' + (state.gender === 'male' ? 'on' : '') + '">남성 ครับ</button>' +
      '<button data-g="female" class="' + (state.gender === 'female' ? 'on' : '') + '">여성 ค่ะ</button></div></div>' +
      '<div class="row"><div class="lbl"><b>효과음</b><span>정답·오답·레벨업 소리</span></div>' +
      '<button class="switch ' + (state.sound ? 'on' : '') + '" id="soundSw" aria-label="효과음"></button></div>' +
      '<div class="row"><div class="lbl"><b>태국어 음성 테스트</b><span id="voiceInfo">' + voiceInfoText() + '</span></div>' +
      '<button class="btn small blue" id="voiceTest">🔊 들어보기</button></div>' +
      '</div>' +

      '<div class="panel">' +
      '<div class="row"><div class="lbl"><b>학습 기록 내보내기</b><span>JSON 파일로 저장 (복습 일정·XP 포함)</span></div>' +
      '<button class="btn small ghost" id="exportBtn">내보내기</button></div>' +
      '<div class="row"><div class="lbl"><b>기록 가져오기</b><span>내보낸 JSON으로 복원</span></div>' +
      '<button class="btn small ghost" id="importBtn">가져오기</button>' +
      '<input type="file" id="importFile" accept="application/json,.json" hidden></div>' +
      '<div class="row"><div class="lbl"><b class="hazard">기록 초기화</b><span>학습·복습 기록을 모두 지워요</span></div>' +
      '<button class="btn small ghost" id="resetBtn">초기화</button></div>' +
      '</div>' +

      '<div class="panel"><div class="row" style="display:block">' +
      '<div class="kv">' +
      '배운 표현 <b class="mono">' + learned + '</b>개 · 총 XP <b class="mono">' + state.xp + '</b> · 레슨 <b class="mono">' + state.sessions + '</b>회<br>' +
      '버전 ' + esc(DATA.version) + ' (' + esc(DATA.updated) + ')<br>' +
      '홈 화면에 추가: 브라우저 메뉴 › <b>홈 화면에 추가</b>를 누르면 앱처럼 열려요.' +
      '</div></div></div>';

    $('#view').innerHTML = html;

    $$('#genderSeg button').forEach(function (b) {
      b.onclick = function () {
        state.gender = b.dataset.g; save();
        $$('#genderSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
        toast(state.gender === 'male' ? '남성 화자(ครับ)로 설정했어요.' : '여성 화자(ค่ะ)로 설정했어요.');
      };
    });
    $('#soundSw').onclick = function () {
      state.sound = !state.sound; save();
      this.classList.toggle('on', state.sound);
      if (state.sound) sfx('correct');
      toast(state.sound ? '효과음을 켰어요.' : '효과음을 껐어요.');
    };
    $('#voiceTest').onclick = function () {
      speak('สวัสดีครับ', 1, { id: 'u1-1', kind: 's' });
      setTimeout(function () { speak(state.gender === 'female' ? 'ขอบคุณค่ะ' : 'ขอบคุณครับ', 0.8, { id: 'u1-2', kind: 's' }); }, 1600);
    };
    $('#exportBtn').onclick = exportData;
    $('#importBtn').onclick = function () { $('#importFile').click(); };
    $('#importFile').onchange = onImportFile;
    $('#resetBtn').onclick = function () {
      if (!window.confirm('학습 기록과 복습 일정을 모두 지울까요? 되돌릴 수 없어요.')) return;
      state = blank(); save(); renderTopbar(); renderSettings(); toast('기록을 초기화했어요.');
    };
  }

  function voiceInfoText() {
    loadVoices();
    var v = thaiVoice();
    return '앱에 담은 태국어 원어민 발음(남/여)을 씀니다' + (v ? ' · 기기 음성도 있음(' + v.name + ')' : ' · 기기 음성 없어도 소리 나요');
  }

  function exportData() {
    var payload = { app: 'thai-learner', version: DATA.version, exportedAt: new Date().toISOString(), state: state };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '태국어-학습기록-' + dayKey() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast('학습 기록을 내보냈어요.');
  }

  function onImportFile(e) {
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var o = JSON.parse(fr.result);
        var s = o && o.state ? o.state : o;
        if (!s || typeof s !== 'object' || !s.items) throw new Error('bad');
        if (!window.confirm('가져온 기록으로 지금 기록을 바꿀까요? (배운 표현 ' + Object.keys(s.items).length + '개)')) return;
        var b = blank();
        for (var k in b) if (s[k] === undefined) s[k] = b[k];
        state = s; save(); renderTopbar(); renderSettings();
        toast('학습 기록을 가져왔어요.');
      } catch (err) {
        toast('파일을 읽지 못했어요. 내보낸 JSON인지 확인해 주세요.');
      }
      e.target.value = '';
    };
    fr.readAsText(f);
  }

  /* ---------- 예문/성별 처리 ---------- */
  function sentenceFor(it) {
    if (!it.sentence) return null;
    if (state.gender === 'male') return it.sentence;
    return {
      th: it.sentence.th.replace(/ครับ/g, 'ค่ะ'),
      ko: it.sentence.ko,
      chips: it.sentence.chips.map(function (c) { return c.replace(/ครับ/g, 'ค่ะ'); })
    };
  }

  /* ---------- 레슨 엔진 ---------- */
  var L = null;
  var matchSel = null;
  var buildPick = [];
  var buildChips = [];

  function buildUnitSteps(items) {
    var sh = shuffle(items);
    var steps = [];
    var matchIds = sh.slice(0, Math.min(4, sh.length)).map(function (i) { return i.id; });
    sh.forEach(function (it, i) {
      steps.push({ type: 'audio', id: it.id });
      if (i === 1 && matchIds.length >= 3) steps.push({ type: 'match', ids: matchIds });
      steps.push({ type: 'choice', id: it.id });
    });
    var builds = shuffle(items.filter(function (it) { return it.sentence; })).slice(0, 2);
    builds.forEach(function (b, k) {
      var pos = Math.min(steps.length, Math.floor(steps.length * 0.55) + k * 2);
      steps.splice(pos, 0, { type: 'build', id: b.id });
    });
    // 따라쓰기 — Unit 2는 글자 맛보기 단어, 다른 유닛은 대표 글자 하나
    var tracePool = items.filter(function (it) { return it.unitId === 'u2'; });
    var traceItem = shuffle(tracePool.length ? tracePool : items)[0];
    if (traceItem) steps.splice(Math.min(steps.length, Math.round(steps.length * 0.4)), 0, { type: 'trace', id: traceItem.id });
    // 따라읽기 — 예문이 있는 표현으로 한 번
    var speakPool = items.filter(function (it) { return it.sentence; });
    var speakItem = shuffle(speakPool.length ? speakPool : items)[0];
    if (speakItem) steps.splice(Math.max(0, steps.length - 1), 0, { type: 'speak', id: speakItem.id });
    return steps;
  }

  function buildReviewSteps(items) {
    var steps = [];
    shuffle(items).forEach(function (it, i) {
      steps.push({ type: i % 2 ? 'choice' : 'audio', id: it.id });
    });
    var b = shuffle(items.filter(function (it) { return it.sentence; }))[0];
    if (b && items.length >= 2) steps.push({ type: 'build', id: b.id });
    var s = b || shuffle(items)[0];
    if (s && items.length >= 2) steps.push({ type: 'speak', id: s.id });
    return steps;
  }

  function startLesson(mode, unitId, items) {
    if (!items || !items.length) return;
    if (state.hearts <= 0) { state.hearts = 5; }   // 하트 0으로 레슨을 시작하지 않도록
    document.body.classList.add('in-lesson');
    L = {
      mode: mode, unitId: unitId, items: items,
      cards: mode === 'unit' ? items.slice() : [],
      cardIdx: 0,
      phase: mode === 'unit' ? 'intro' : 'quiz',
      steps: mode === 'unit' ? buildUnitSteps(items) : buildReviewSteps(items),
      idx: 0, done: 0, correct: 0, wrong: 0, xp: 0,
      wrongIds: {}, graded: {}, requeued: {}, hearts: state.hearts, finished: false,
      startedAt: Date.now()
    };
    renderLesson();
  }

  function exitLesson() {
    exitLessonTo('learn');
  }
  function exitLessonTo(tab) {
    L = null;
    document.body.classList.remove('in-lesson', 'has-feedback');
    hideFeedback();
    renderTopbar();
    route(tab);
  }

  function lessonTop(withProgress) {
    var pct = 0;
    if (withProgress && L) {
      var remain = Math.max(0, L.steps.length - L.idx);
      pct = L.done + remain > 0 ? Math.round(L.done / (L.done + remain) * 100) : 0;
    }
    return '<div class="lesson-top">' +
      '<button class="close" id="closeLesson" aria-label="닫기">✕</button>' +
      (withProgress ? '<div class="progress"><i style="width:' + pct + '%"></i></div><div class="hp">❤️ ' + L.hearts + '</div>'
        : '<div class="progress"><i style="width:0%"></i></div>') +
      '</div>';
  }

  function renderLesson() {
    if (!L) return;
    hideFeedback();
    var view = $('#view');
    if (L.phase === 'intro') {
      view.innerHTML = introHTML();
      $('#startBtn').onclick = function () {
        sfx('tap');
        L.phase = L.cards.length ? 'cards' : 'quiz';
        renderLesson();
      };
    } else if (L.phase === 'cards') {
      view.innerHTML = cardHTML();
      var cardItem = L.cards[L.cardIdx];
      $$('[data-speak]').forEach(function (b) {
        b.onclick = function () { speak(cardItem.th, parseFloat(b.dataset.speak) || 1, { id: cardItem.id, kind: 'w' }); };
      });
      $('#cardNext').onclick = function () {
        sfx('tap');
        L.cardIdx += 1;
        if (L.cardIdx >= L.cards.length) L.phase = 'quiz';
        renderLesson();
      };
      setTimeout(function () { if (L && L.phase === 'cards') speak(cardItem.th, 1, { id: cardItem.id, kind: 'w' }); }, 320);
    } else if (L.phase === 'quiz') {
      if (L.idx >= L.steps.length) { finishLesson(); return; }
      var st = L.steps[L.idx];
      if (st.type === 'audio') view.innerHTML = audioQHTML(st);
      else if (st.type === 'choice') view.innerHTML = choiceQHTML(st);
      else if (st.type === 'match') view.innerHTML = matchHTML(st);
      else if (st.type === 'trace') view.innerHTML = traceHTML(st);
      else if (st.type === 'speak') view.innerHTML = speakHTML(st);
      else view.innerHTML = buildHTML(st);
      bindStep(st);
    } else if (L.phase === 'done') {
      view.innerHTML = doneHTML();
      $('#goReview').onclick = function () { exitLessonTo('review'); };
      $('#goHome').onclick = function () { exitLessonTo('learn'); };
    }

    var cl = $('#closeLesson');
    if (cl) cl.onclick = askQuit;
    window.scrollTo(0, 0);
  }

  function askQuit() {
    if (L && L.phase === 'done') { exitLesson(); return; }
    if (!window.confirm('레슨을 그만둘까요? 지금까지 푼 문제의 복습 일정은 저장돼요.')) return;
    exitLesson();
  }

  function introHTML() {
    var u = unitById(L.unitId);
    var ref = '';
    if (u && u.reference) {
      ref = '<div class="panel" style="margin-top:14px"><div class="row" style="display:block">' +
        '<b style="font-size:13px">' + esc(u.reference.title) + '</b>' +
        '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px">' +
        u.reference.rows.map(function (r) {
          return '<div style="background:#FBFBF9;border:1px solid #EEE;border-radius:10px;padding:6px 4px;text-align:center">' +
            '<div style="font-size:10px;color:#999;font-weight:800">' + esc(r.n) + '</div>' +
            '<div style="font-family:var(--thai);font-size:16px;font-weight:600">' + esc(r.th) + '</div>' +
            '<div style="font-size:11px;color:#777;font-weight:700">' + esc(r.ko) + '</div></div>';
        }).join('') +
        '</div></div></div>';
    }
    return '<div class="lesson">' + lessonTop(false) +
      '<div class="lesson-body">' +
      '<div class="unit-head ' + unitVar(u.color) + '" style="margin-top:6px">' +
      '<div class="u-top"><span>' + u.icon + '</span> UNIT ' + u.order + ' · ' + (L.mode === 'review' ? '복습' : '레슨') + '</div>' +
      '<h3>' + esc(u.title) + '</h3>' +
      '<div class="u-sub">' + esc(u.subtitle) + '</div>' +
      '</div>' +
      '<div class="section-title"><h2>이번에 배울 표현</h2><small>' + L.items.length + '개</small></div>' +
      '<div class="panel">' + L.items.map(function (it) {
        return '<div class="row"><div class="lbl"><b style="font-family:var(--thai);font-size:19px">' + esc(it.th) + '</b>' +
          '<span>' + esc(it.ko) + ' · ' + esc(it.meaning) + '</span></div></div>';
      }).join('') + '</div>' +
      ref +
      '<div style="flex:1;min-height:14px"></div>' +
      '<button class="btn wide" id="startBtn">시작하기</button>' +
      '</div></div>';
  }

  function cardHTML() {
    var it = L.cards[L.cardIdx];
    var s = sentenceFor(it);
    return '<div class="lesson">' + lessonTop(false) +
      '<div class="lesson-body card-wrap">' +
      '<div class="card-count">새 표현 ' + (L.cardIdx + 1) + ' / ' + L.cards.length + '</div>' +
      '<div class="newcard">' +
      '<span class="tag">새 단어</span>' +
      '<div class="big">' + esc(it.th) + '</div>' +
      '<div class="pron">[' + esc(it.ko) + ']</div>' +
      '<div class="roman">' + esc(it.roman) + '</div>' +
      '<div class="mean">' + esc(it.meaning) + '</div>' +
      '<div class="speak-row">' +
      '<button class="speak" data-speak="1">🔊</button>' +
      '<button class="speak slow" data-speak="0.6">🐢 천천히</button></div>' +
      '<div class="tip"><b>💡 팁</b> ' + esc(it.tip) +
      (s ? '<br><br><b>예문</b> <span class="th">' + esc(s.th) + '</span> — ' + esc(s.ko) : '') +
      '</div></div>' +
      '<div style="flex:1;min-height:12px"></div>' +
      '<button class="btn wide" id="cardNext" style="margin-top:14px">계속</button>' +
      '</div></div>';
  }

  function optsHTML(correctId, field, isThai) {
    var correct = ITEMS[correctId];
    var pool = Object.keys(ITEMS).filter(function (id) { return id !== correctId; });
    var sameUnit = pool.filter(function (id) { return ITEMS[id].unitId === correct.unitId; });
    var pick = shuffle(sameUnit).slice(0, 3);
    if (pick.length < 3) {
      var rest = shuffle(pool.filter(function (id) { return pick.indexOf(id) < 0; })).slice(0, 3 - pick.length);
      pick = pick.concat(rest);
    }
    var all = shuffle([correctId].concat(pick));
    return '<div class="options">' + all.map(function (id, i) {
      var it = ITEMS[id];
      var label = field === 'meaning' ? esc(it.meaning) : esc(it.th);
      return '<button class="option" data-id="' + id + '" data-correct="' + (id === correctId ? 1 : 0) + '">' +
        '<span class="num">' + (i + 1) + '</span>' +
        (isThai ? '<span class="opt-thai">' + label + '</span>' : '<span>' + label + '</span>') +
        '</button>';
    }).join('') + '</div>';
  }

  function audioQHTML(st) {
    var it = ITEMS[st.id];
    return '<div class="lesson">' + lessonTop(true) +
      '<div class="lesson-body">' +
      '<div class="prompt-label">듣기 · 태국어를 듣고 뜻을 고르세요</div>' +
      '<div class="q-card" style="padding:22px 14px">' +
      '<div style="font-size:40px;line-height:1" aria-hidden="true">🔊</div>' +
      '<div class="q-sub">' + (st.requeued ? '다시 한 번 들어볼까요?' : '버튼을 눌러 다시 들어도 돼요') + '</div>' +
      '<div class="speak-row">' +
      '<button class="speak" data-speak="1">🔊</button>' +
      '<button class="speak slow" data-speak="0.6">🐢 천천히</button></div>' +
      '<div id="scriptBox" style="margin-top:12px;display:none">' +
      '<div class="q-thai small">' + esc(it.th) + '</div>' +
      '<div class="q-sub">' + esc(it.ko) + ' · ' + esc(it.roman) + '</div></div>' +
      '<button class="btn small ghost" id="showScript" style="margin-top:12px">힌트 보기</button>' +
      '</div>' +
      optsHTML(st.id, 'meaning', false) +
      '</div></div>';
  }

  function choiceQHTML(st) {
    var it = ITEMS[st.id];
    return '<div class="lesson">' + lessonTop(true) +
      '<div class="lesson-body">' +
      '<div class="prompt-label">뜻을 보고 태국어를 고르세요</div>' +
      '<div class="q-card">' +
      '<div class="q-thai small">' + esc(it.meaning) + '</div>' +
      '<div class="q-sub">' + (st.requeued ? '방금 틀린 표현이에요' : '알맞은 태국어를 골라 보세요') + '</div>' +
      '</div>' +
      optsHTML(st.id, 'th', true) +
      '</div></div>';
  }

  function matchHTML(st) {
    var pairs = st.ids.map(function (id) { return ITEMS[id]; });
    var left = shuffle(pairs), right = shuffle(pairs);
    matchSel = { left: null, right: null };
    return '<div class="lesson">' + lessonTop(true) +
      '<div class="lesson-body">' +
      '<div class="prompt-label">짝 맞추기 · 태국어와 뜻을 연결하세요</div>' +
      '<div class="match-grid">' +
      '<div class="match-col">' + left.map(function (it) {
        return '<button class="match-item th" data-side="left" data-id="' + it.id + '">' + esc(it.th) + '</button>';
      }).join('') + '</div>' +
      '<div class="match-col">' + right.map(function (it) {
        return '<button class="match-item" data-side="right" data-id="' + it.id + '">' + esc(it.meaning) + '</button>';
      }).join('') + '</div>' +
      '</div>' +
      '<p class="legend">4쌍을 모두 맞히면 다음 문제로 넘어가요.</p>' +
      '</div></div>';
  }

  function buildHTML(st) {
    var it = ITEMS[st.id];
    var s = sentenceFor(it);
    buildPick = [];
    buildChips = shuffle(s.chips.map(function (c, i) { return { key: i, text: c }; }));
    return '<div class="lesson">' + lessonTop(true) +
      '<div class="lesson-body">' +
      '<div class="prompt-label">문장 조립 · 뜻에 맞게 순서대로 놓으세요</div>' +
      '<div class="q-card" style="padding:14px"><div style="font-size:15px;font-weight:900">' + esc(s.ko) + '</div>' +
      '<div class="q-sub">' + esc(it.meaning) + ' 표현을 넣어 만들어 보세요</div></div>' +
      '<div class="build-slots" id="slots"></div>' +
      '<div class="chips" id="chips">' + buildChips.map(function (c) {
        return '<button class="chipword" data-key="' + c.key + '">' + esc(c.text) + '</button>';
      }).join('') + '</div>' +
      '<div style="flex:1;min-height:16px"></div>' +
      '<button class="btn wide" id="buildCheck" disabled>정답 확인</button>' +
      '</div></div>';
  }

  function bindStep(st) {
    // 발음 버튼 (data-speak-kind="s"면 예문)
    $$('[data-speak]').forEach(function (b) {
      b.onclick = function (e) {
        e.preventDefault();
        var it = ITEMS[st.id];
        var kind = b.dataset.speakKind === 's' ? 's' : 'w';
        if (!it) { return; }
        var txt = it.th;
        if (kind === 's' && it.sentence) txt = sentenceFor(it).th;
        speak(txt, parseFloat(b.dataset.speak) || 1, { id: it.id, kind: kind });
      };
    });

    if (st.type === 'intro') return;

    if (st.type === 'audio' || st.type === 'choice') {
      $$('.option').forEach(function (b) {
        b.onclick = function () { answerOption(b, st); };
      });
      if (st.type === 'audio') {
        var sb = $('#scriptBox'), sbBtn = $('#showScript');
        if (sbBtn) sbBtn.onclick = function () {
          var show = sb.style.display === 'none';
          sb.style.display = show ? 'block' : 'none';
          sbBtn.textContent = show ? '글자 숨기기' : '힌트 보기';
        };
        setTimeout(function () { speak(ITEMS[st.id].th, 1, { id: st.id, kind: 'w' }); }, 320);
      }
    } else if (st.type === 'match') {
      $$('.match-item').forEach(function (b) {
        b.onclick = function () { onMatchTap(b, st); };
      });
    } else if (st.type === 'build') {
      var it = ITEMS[st.id];
      var s = sentenceFor(it);
      function paint() {
        var slots = $('#slots');
        slots.innerHTML = buildPick.map(function (c, idx) {
          return '<button class="chipword in-slot" data-pick="' + idx + '">' + esc(c.text) + '</button>';
        }).join('');
        $$('[data-pick]', slots).forEach(function (b) {
          b.onclick = function () {
            var i = Number(b.dataset.pick);
            var chip = buildPick.splice(i, 1)[0];
            buildPick = buildPick;
            paint();
            sfx('tap');
          };
        });
        $$('#chips .chipword').forEach(function (b) {
          b.classList.toggle('used', !!buildPick.filter(function (c) { return c.key === Number(b.dataset.key); }).length);
        });
        $('#buildCheck').disabled = buildPick.length === 0;
      }
      $$('#chips .chipword').forEach(function (b) {
        b.onclick = function () {
          if (b.classList.contains('used')) return;
          var key = Number(b.dataset.key);
          buildPick.push(buildChips.filter(function (c) { return c.key === key; })[0]);
          sfx('tap');
          paint();
        };
      });
      $('#buildCheck').onclick = function () {
        var made = buildPick.map(function (c) { return c.text; }).join('');
        var target = s.th.replace(/\s/g, '');
        var ok = made === target;
        var btns = $$('#chips .chipword');
        btns.forEach(function (b) { b.disabled = true; });
        $('#buildCheck').disabled = true;
        if (ok) sfx('correct'); else sfx('wrong');
        handleResult(ok, it, st, s);
      };
    } else if (st.type === 'trace') {
      bindTrace(st);
    } else if (st.type === 'speak') {
      bindSpeak(st);
    }
  }

  /* ---------- 따라쓰기 (Trace) ---------- */
  var T = null;

  // 따라 그릴 글자: Unit 2는 단어의 글자들, 그 밖의 유닛은 대표 자음 하나
  function traceChars(it) {
    var chars = Array.from(String(it.th)).filter(function (c) { return !/\s/.test(c); });
    if (!chars.length) return ['ก'];
    if (it.unitId === 'u2') return chars.slice(0, 3);
    for (var i = 0; i < chars.length; i++) {
      if (chars[i] >= '\u0E01' && chars[i] <= '\u0E2E') return [chars[i]];   // 태국어 자음
    }
    return [chars[0]];
  }

  function traceHTML(st) {
    var it = ITEMS[st.id];
    var s = sentenceFor(it);
    T = { st: st, chars: traceChars(it), i: 0, strokes: [], cur: null, drawing: false, closed: false };
    return '<div class="lesson">' + lessonTop(true) +
      '<div class="lesson-body">' +
      '<div class="prompt-label">따라쓰기 · 연한 글자를 손가락으로 따라 그려 보세요</div>' +
      '<div class="trace-head">' +
      '<div class="trace-word"><b class="th">' + esc(it.th) + '</b>' +
      '<span>' + esc(it.ko) + ' · ' + esc(it.meaning) + (s && s.ko !== it.meaning ? ' · ' + esc(s.ko) : '') + '</span></div>' +
      '<button class="speak" data-speak="1" data-speak-kind="w">🔊</button></div>' +
      '<div class="trace-wrap">' +
      '<canvas id="traceCanvas" aria-label="태국어 글자 따라쓰기"></canvas>' +
      '<div class="trace-badge" id="traceProgress"></div>' +
      '</div>' +
      '<p class="legend trace-legend">글자를 덮을 만큼 따라 그리면 통과예요. 점을 듬성듬성 찍어도 돼요.</p>' +
      '<div style="flex:1;min-height:10px"></div>' +
      '<div class="trace-actions">' +
      '<button class="btn ghost" id="traceClear">지우기</button>' +
      '<button class="btn" id="traceCheck">완성 확인</button></div>' +
      '</div></div>';
  }

  function traceCanvas() { return $('#traceCanvas'); }

  function traceSize(c) { return { w: c.width, h: c.height }; }

  function traceFont(c, ch) {
    var size = c.height * 0.78;
    var tmp = c.getContext('2d');
    tmp.font = '700 ' + size + 'px "Noto Sans Thai", "Leelawadee UI", Tahoma, sans-serif';
    var w = tmp.measureText(ch).width;
    var max = c.width * 0.8;
    if (w > max) size = Math.floor(size * max / w);
    return '700 ' + size + 'px "Noto Sans Thai", "Leelawadee UI", Tahoma, sans-serif';
  }

  function tracePaint() {
    var c = traceCanvas();
    if (!c || !T) return;
    var ctx = c.getContext('2d');
    var ch = T.chars[T.i];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    // 가이드 글자
    var font = traceFont(c, ch);
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ECECEC';
    ctx.fillText(ch, c.width / 2, c.height / 2);
    // 내가 그린 획
    ctx.strokeStyle = '#58CC02';
    ctx.lineWidth = Math.max(8, c.width * 0.055);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    function drawStroke(pts) {
      if (!pts || !pts.length) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      if (pts.length === 1) { ctx.lineTo(pts[0].x + 0.01, pts[0].y + 0.01); }
      for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }
    T.strokes.forEach(drawStroke);
    if (T.cur) drawStroke(T.cur);
  }

  function dilate(mask, w, h, r) {
    var out = new Uint8Array(w * h);
    var row = new Uint8Array(w);
    var i, x, y;
    // 가로 팽창
    for (y = 0; y < h; y++) {
      var base = y * w, acc = 0;
      for (x = 0; x < w; x++) { row[x] = 0; }
      for (x = 0; x < w; x++) {
        if (mask[base + x]) {
          var a = Math.max(0, x - r), b = Math.min(w - 1, x + r);
          for (i = a; i <= b; i++) row[i] = 1;
        }
      }
      for (x = 0; x < w; x++) out[base + x] = row[x];
    }
    // 세로 팽창
    var col = new Uint8Array(h);
    for (x = 0; x < w; x++) {
      for (y = 0; y < h; y++) col[y] = 0;
      for (y = 0; y < h; y++) {
        if (out[y * w + x]) {
          var c0 = Math.max(0, y - r), c1 = Math.min(h - 1, y + r);
          for (i = c0; i <= c1; i++) col[i] = 1;
        }
      }
      for (y = 0; y < h; y++) if (col[y]) out[y * w + x] = 1;
    }
    return out;
  }

  function traceScore() {
    var c = traceCanvas();
    var ch = T.chars[T.i];
    var w = c.width, h = c.height, n = w * h;
    // 가이드 마스크
    var mc = document.createElement('canvas'); mc.width = w; mc.height = h;
    var mx = mc.getContext('2d');
    mx.font = traceFont(c, ch);
    mx.textAlign = 'center'; mx.textBaseline = 'middle';
    mx.fillStyle = '#fff';
    mx.fillText(ch, w / 2, h / 2);
    var md = mx.getImageData(0, 0, w, h).data;
    var guide = new Uint8Array(n);
    for (var p = 0; p < n; p++) guide[p] = md[p * 4 + 3] > 40 ? 1 : 0;
    // 그린 마스크
    var dd = c.getContext('2d').getImageData(0, 0, w, h).data;
    var ink = new Uint8Array(n);
    var inkCount = 0;
    for (var q = 0; q < n; q++) { if (dd[q * 4 + 3] > 30) { ink[q] = 1; inkCount++; } }
    if (!inkCount) return { coverage: 0, extra: 1 };
    var r = Math.max(6, Math.round(w * 0.03));
    var inkNear = dilate(ink, w, h, r);
    var guideNear = dilate(guide, w, h, r);
    var guideCount = 0, covered = 0, extra = 0;
    for (var k = 0; k < n; k++) {
      if (guide[k]) { guideCount++; if (inkNear[k]) covered++; }
      if (ink[k] && !guideNear[k]) extra++;
    }
    return {
      coverage: guideCount ? covered / guideCount : 0,
      extra: inkCount ? extra / inkCount : 1
    };
  }

  function bindTrace(st) {
    var c = traceCanvas();
    if (!c || !T) return;
    // 고해상도 캔버스
    c.width = 600; c.height = 600;
    tracePaint();
    var prog = $('#traceProgress');
    function paintProgress() {
      prog.textContent = T.chars.length > 1 ? ('글자 ' + (T.i + 1) + ' / ' + T.chars.length + ' · ' + T.chars[T.i]) : T.chars[T.i];
    }
    paintProgress();

    function local(e) {
      var rect = c.getBoundingClientRect();
      var sx = c.width / (rect.width || 1), sy = c.height / (rect.height || 1);
      return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * sy };
    }
    function down(e) {
      if (T.closed) return;
      e.preventDefault();
      try { c.setPointerCapture(e.pointerId); } catch (err) { }
      T.drawing = true;
      T.cur = [local(e)];
      tracePaint();
    }
    function move(e) {
      if (!T.drawing || T.closed) return;
      e.preventDefault();
      T.cur.push(local(e));
      tracePaint();
    }
    function up() {
      if (!T.drawing) return;
      T.drawing = false;
      if (T.cur && T.cur.length) T.strokes.push(T.cur);
      T.cur = null;
      tracePaint();
    }
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', up);

    $('#traceClear').onclick = function () {
      T.strokes = []; T.cur = null; T.drawing = false;
      sfx('tap');
      tracePaint();
      toast('지웠어요. 다시 따라 그려 보세요.');
    };

    $('#traceCheck').onclick = function () {
      if (T.closed) return;
      var sc = traceScore();
      if (sc.coverage >= 0.4 && sc.extra <= 0.65) {
        sfx('correct');
        if (T.i < T.chars.length - 1) {
          T.i += 1; T.strokes = []; T.cur = null;
          tracePaint(); paintProgress();
          toast('좋아요! 다음 글자도 따라 그려 보세요.');
          return;
        }
        T.closed = true;
        var it = ITEMS[st.id];
        handleResult(true, it, st, sentenceFor(it), {
          title: '잘 그렸어요!',
          detail: '<span class="th">' + esc(it.th) + '</span> · ' + esc(it.meaning) + ' — 글자를 잘 따라 그렸어요.'
        });
      } else {
        sfx('tap');
        var msg = sc.coverage < 0.4
          ? '아직 획이 모자라요. 연한 글자 선을 덮도록 조금 더 그려 보세요.'
          : '글자 밖에 많이 그렸어요. 연한 글자 안쪽을 따라가 보세요.';
        toast(msg);
      }
    };
  }

  /* ---------- 따라읽기 (Speak · Shadowing) ---------- */
  var REC = null;
  var MIC = null;

  function speakHTML(st) {
    var it = ITEMS[st.id];
    var s = sentenceFor(it);
    var target = s ? s.th : it.th;
    return '<div class="lesson">' + lessonTop(true) +
      '<div class="lesson-body">' +
      '<div class="prompt-label">따라읽기 · 듣고 따라 말해 보세요</div>' +
      '<div class="q-card speak-card">' +
      '<div class="q-thai small">' + esc(target) + '</div>' +
      '<div class="q-sub">' + esc(it.ko) + ' · ' + esc(it.roman) + (s ? ' · ' + esc(s.ko) : '') + '</div>' +
      '<div class="speak-row">' +
      '<button class="speak" data-speak="1" data-speak-kind="s">🔊</button>' +
      '<button class="speak slow" data-speak="0.65" data-speak-kind="s">🐢 천천히</button></div>' +
      '</div>' +
      '<div class="mic-wrap">' +
      '<button class="mic" id="micBtn">🎤 따라 읽기</button>' +
      '<div class="mic-hint" id="micHint">마이크를 누르고 태국어로 따라 말해 보세요.</div></div>' +
      '<div id="speakResult"></div>' +
      '<div id="speakFallback"></div>' +
      '<div style="flex:1;min-height:10px"></div>' +
      '</div></div>';
  }

  function cleanThai(s) {
    return String(s || '')
      .replace(/[\s\u200b\u200c\u200d\ufeff.,!?\u0e2f\u0e46"'“”‘’~·]/g, '');
  }

  function similarity(a, b) {
    var x = Array.from(cleanThai(a)), y = Array.from(cleanThai(b));
    if (!x.length || !y.length) return 0;
    var prev = [], cur = [];
    for (var j = 0; j <= y.length; j++) prev[j] = j;
    for (var i = 1; i <= x.length; i++) {
      cur = [i];
      for (var k = 1; k <= y.length; k++) {
        var cost = x[i - 1] === y[k - 1] ? 0 : 1;
        cur[k] = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + cost);
      }
      prev = cur;
    }
    var dist = prev[y.length];
    return Math.max(0, 1 - dist / Math.max(x.length, y.length));
  }

  function bindSpeak(st) {
    var it = ITEMS[st.id];
    var s = sentenceFor(it);
    var target = s ? s.th : it.th;
    var micBtn = $('#micBtn'), hint = $('#micHint'), out = $('#speakResult'), fb = $('#speakFallback');
    var tries = 0;
    var fallbackShown = false;
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var listening = false;

    function fallback(msg) {
      if (fallbackShown) {
        var m = $('#fbMsg');
        if (m && msg) m.textContent = msg;
        return;
      }
      fallbackShown = true;
      micBtn.classList.remove('on');
      micBtn.disabled = true;
      var chips = (s && s.chips ? s.chips : Array.from(target)).map(function (c, i) {
        return '<button class="fb-chip" data-chip="' + i + '">' + esc(c) + '</button>';
      }).join('');
      var canRec = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
      fb.innerHTML = '<div class="fallback">' +
        '<b id="fbMsg">' + esc(msg || '마이크를 쓸 수 없어요.') + '</b>' +
        '<p>소리 내어 따라 읽은 뒤 아래에서 확인해 주세요.</p>' +
        '<div class="fb-chips">' + chips + '</div>' +
        (canRec ? '<button class="btn small ghost" id="recBtn" style="margin-top:10px">🎙 녹음해서 들어보기</button><div class="rec-state" id="recState"></div>' : '') +
        '<button class="btn wide" id="selfOk" style="margin-top:10px">따라 읽었어요 ✓</button>' +
        '</div>';
      $$('.fb-chip', fb).forEach(function (b) {
        b.onclick = function () { b.classList.toggle('on'); sfx('tap'); };
      });
      var self = $('#selfOk');
      if (self) self.onclick = function () {
        handleResult(true, it, st, s, {
          title: '따라 읽었어요!',
          detail: '<span class="th">' + esc(target) + '</span> — 소리 내어 따라 읽었어요. ' + esc(s ? s.ko : it.meaning)
        });
      };
      var rec = $('#recBtn');
      if (rec) rec.onclick = function () { toggleRecord(rec); };
    }

    function toggleRecord(recBtn) {
      var stateEl = $('#recState');
      if (MIC && MIC.state === 'recording') {
        try { MIC.stop(); } catch (e) { }
        return;
      }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        var chunks = [];
        var mr;
        try { mr = new MediaRecorder(stream); } catch (e) { stateEl.textContent = '이 브라우저에서는 녹음이 안 돼요.'; return; }
        MIC = mr;
        mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        mr.onstop = function () {
          stream.getTracks().forEach(function (t) { t.stop(); });
          var blob = new Blob(chunks, { type: chunks[0] ? chunks[0].type : 'audio/webm' });
          var url = URL.createObjectURL(blob);
          var a = new Audio(url);
          curAudio = a;
          a.play().catch(function () { });
          recBtn.textContent = '🎙 다시 녹음하기';
          if (stateEl) stateEl.textContent = '내 목소리를 재생했어요. 원어민 발음과 비교해 보세요.';
          MIC = null;
        };
        mr.start();
        recBtn.textContent = '⏹ 녹음 끝내고 듣기';
        if (stateEl) stateEl.textContent = '녹음 중… 다 읽었으면 버튼을 다시 누르세요.';
        setTimeout(function () { if (MIC && MIC.state === 'recording') { try { MIC.stop(); } catch (e) { } } }, 8000);
      }).catch(function () {
        if (stateEl) stateEl.textContent = '마이크 권한이 없어 녹음할 수 없어요. 따라 읽었어요 버튼을 눌러 주세요.';
      });
    }

    function retry(score, heardTxt) {
      out.innerHTML = '<div class="speak-score bad">' +
        '<b>조금 다르게 들렸어요</b>' +
        '<p>들은 말: <span class="th">' + esc(heardTxt || '') + '</span></p>' +
        '<button class="btn small" id="retryBtn">다시 말해 보기</button></div>';
      $('#retryBtn').onclick = function () {
        out.innerHTML = '';
        heard.length = 0;
        tries += 1;
        if (tries >= 2) fallback('음성 인식이 계속 어려우면 직접 확인해도 돼요.');
        else micBtn.click();
      };
    }

    var heard = [];
    micBtn.onclick = function () {
      if (!SR) { fallback('이 브라우저는 음성 인식을 지원하지 않아요.'); return; }
      if (listening) return;
      listening = true;
      heard = [];
      out.innerHTML = '';
      try {
        var r = new SR();
        REC = r;
        r.lang = 'th-TH';
        r.interimResults = true;
        r.continuous = false;
        try { r.maxAlternatives = 3; } catch (e) { }
        micBtn.classList.add('on');
        micBtn.textContent = '👂 듣고 있어요…';
        hint.textContent = '태국어로 따라 말해 보세요.';
        var errored = false;
        r.onresult = function (e) {
          var txt = '';
          for (var i = e.resultIndex; i < e.results.length; i++) txt += e.results[i][0].transcript;
          if (txt.trim()) { heard.push(txt); hint.textContent = '「' + txt.trim() + '」'; }
        };
        r.onerror = function (e) {
          errored = true;
          listening = false;
          micBtn.classList.remove('on');
          micBtn.textContent = '🎤 따라 읽기';
          var code = e && e.error;
          if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') fallback('마이크를 쓸 수 없어요.');
          else if (code === 'network') fallback('음성 인식 서버에 연결하지 못했어요.');
          else if (code === 'language-not-supported') fallback('이 기기에서는 태국어 음성 인식을 지원하지 않아요.');
          else fallback('음성 인식이 잘 안 됐어요.');
        };
        r.onend = function () {
          listening = false;
          micBtn.classList.remove('on');
          micBtn.textContent = '🎤 따라 읽기';
          if (errored) return;
          if (!heard.length) { fallback('목소리를 듣지 못했어요.'); return; }
          var best = 0, bestTxt = '';
          heard.forEach(function (t) {
            var sc = similarity(target, t);
            if (sc > best) { best = sc; bestTxt = t; }
          });
          if (best >= 0.55) {
            handleResult(true, it, st, s, {
              title: '잘 읽었어요!',
              detail: '<span class="th">' + esc(target) + '</span> — 잘 들었어요! (비슷함 ' + Math.round(best * 100) + '%)'
            });
          } else {
            sfx('wrong');
            retry(best, bestTxt);
          }
        };
        r.start();
        setTimeout(function () { try { if (listening) r.stop(); } catch (e) { } }, 9000);
      } catch (e) {
        listening = false;
        fallback('마이크를 시작하지 못했어요.');
      }
    };
  }

  function onMatchTap(btn, st) {
    if (btn.classList.contains('matched')) return;
    var side = btn.dataset.side;
    if (matchSel[side] === btn) { btn.classList.remove('sel'); matchSel[side] = null; return; }
    if (matchSel[side]) matchSel[side].classList.remove('sel');
    matchSel[side] = btn;
    btn.classList.add('sel');
    sfx('tap');

    if (!matchSel.left || !matchSel.right) return;
    var l = matchSel.left, r = matchSel.right;
    var ok = l.dataset.id === r.dataset.id;
    matchSel = { left: null, right: null };
    l.classList.remove('sel'); r.classList.remove('sel');

    if (ok) {
      l.classList.add('matched'); r.classList.add('matched');
      l.disabled = true; r.disabled = true;
      gradeSession(l.dataset.id, 4);
      sfx('match');
      var left = $$('.match-item[data-side="left"]').filter(function (x) { return !x.classList.contains('matched'); });
      if (!left.length) {
        L.done += 1;
        if (!Object.keys(L.wrongIds).length) L.correct += 1;
        save();
        setTimeout(function () { L.idx++; renderLesson(); }, 520);
      }
    } else {
      l.classList.add('bad'); r.classList.add('bad');
      setTimeout(function () { l.classList.remove('bad'); r.classList.remove('bad'); }, 420);
      L.wrong += 1;
      L.wrongIds[l.dataset.id] = 1;
      gradeSession(l.dataset.id, 2);
      heartsDown();
      requeue(l.dataset.id);
      sfx('wrong');
      save();
      if (!L.hearts) showHeartsOut();
    }
  }

  function requeue(id) {
    var n = L.requeued[id] || 0;
    if (n >= 2) return;
    L.requeued[id] = n + 1;
    var pos = Math.min(L.steps.length, L.idx + 2);
    L.steps.splice(pos, 0, { type: Math.random() < 0.5 ? 'audio' : 'choice', id: id, requeued: true });
  }

  function heartsDown() {
    L.hearts = Math.max(0, L.hearts - 1);
    state.hearts = L.hearts;
    save();
    var hp = $('.lesson-top .hp');
    if (hp) hp.textContent = '❤️ ' + L.hearts;
  }

  function showHeartsOut() {
    if ($('#heartsOut')) return;   // 중복 표시 방지
    var ov = document.createElement('div');
    ov.className = 'overlay';
    ov.id = 'heartsOut';
    ov.innerHTML = '<div class="sheet"><div style="font-size:44px">💔</div>' +
      '<h3>하트를 다 썼어요</h3><p>지금까지 푼 문제는 저장됐어요.<br>하트를 채우고 이어서 할까요?</p>' +
      '<button class="btn wide" id="refill">하트 5개 채우고 계속</button>' +
      '<button class="btn wide ghost" id="stopLesson" style="margin-top:8px">그만두기</button></div>';
    document.body.appendChild(ov);
    $('#refill').onclick = function () {
      L.hearts = 5; state.hearts = 5; save();
      var st = L.steps[L.idx];
      if (st) st.answered = false;
      ov.remove();
      hideFeedback();
      document.body.classList.remove('has-feedback');
      L.idx += 1;                       // 이미 답한 문제를 다시 막히지 않도록 다음 문제로
      if (!L || L.idx >= L.steps.length) { finishLesson(); return; }
      renderLesson();
    };
    $('#stopLesson').onclick = function () { ov.remove(); exitLesson(); };
  }

  function answerOption(btn, st) {
    if (st.answered) return;
    st.answered = true;
    var it = ITEMS[st.id];
    var ok = btn.dataset.id === it.id;
    $$('.option').forEach(function (b) {
      b.disabled = true;
      if (b.dataset.id === it.id) b.classList.add('correct');
      else if (b === btn) b.classList.add('wrong');
      else b.classList.add('dim');
    });
    sfx(ok ? 'correct' : 'wrong');
    handleResult(ok, it, st);
  }

  function handleResult(ok, it, st, sentence, opts) {
    opts = opts || {};
    L.done += 1;
    if (ok) {
      L.correct += 1;
      L.xp += st.requeued ? 6 : 10;
      gradeSession(it.id, L.wrongIds[it.id] ? 4 : 5);
    } else {
      L.wrong += 1;
      L.wrongIds[it.id] = 1;
      gradeSession(it.id, 2);
      heartsDown();
      requeue(it.id);
      save();
    }
    var detail = opts.detail;
    if (!detail) {
      if (ok) {
        detail = '<span class="th">' + esc(it.th) + '</span> · ' + esc(it.ko) + ' — ' + esc(it.meaning);
      } else {
        detail = '정답은 <span class="th">' + esc(sentence ? sentence.th : it.th) + '</span> · ' + esc(it.meaning) +
          '<br>다음에 한 번 더 물어볼게요.';
      }
    }
    showFeedback(ok, ok ? (opts.title || '정답이에요!') : '아쉬워요', detail, function () {
      hideFeedback();
      // 하트가 0이 되어도 맞힌 문제에서는 충전 화면을 띄우지 않는다
      if (!ok && L.hearts <= 0) { showHeartsOut(); return; }
      L.idx += 1;
      renderLesson();
    });
  }

  function showFeedback(ok, title, detail, onNext) {
    var f = $('#feedback');
    if (!f) {
      f = document.createElement('div');
      f.id = 'feedback';
      f.className = 'feedback';
      document.body.appendChild(f);
    }
    f.className = 'feedback ' + (ok ? 'ok' : 'bad');
    f.innerHTML = '<div class="fb-head">' + (ok ? '✅' : '❌') + ' <b>' + esc(title) + '</b></div>' +
      '<div class="fb-body">' + detail + '</div>' +
      '<button class="btn wide fb-btn" id="fbNext">계속</button>';
    f.classList.add('show');
    document.body.classList.add('has-feedback');
    $('#fbNext').onclick = onNext;
    $('#fbNext').focus();
  }
  function hideFeedback() {
    var f = $('#feedback');
    if (f) { f.classList.remove('show'); f.innerHTML = ''; }
    document.body.classList.remove('has-feedback');
  }

  function finishLesson() {
    if (L.finished) return;
    L.finished = true;
    L.phase = 'done';
    L.xp += L.mode === 'unit' ? 20 : 12;
    state.xp += L.xp;
    state.sessions += 1;
    state.hearts = Math.max(1, L.hearts);
    addToday();
    if (L.mode === 'unit') {
      var acc = L.correct / Math.max(1, L.correct + L.wrong);
      var prev = state.units[L.unitId] || {};
      state.units[L.unitId] = { completedAt: Date.now(), accuracy: Math.max(prev.accuracy || 0, acc) };
    }
    save();
    sfx('levelup');
    renderLesson();
  }

  function doneHTML() {
    var total = Math.max(1, L.correct + L.wrong);
    var acc = Math.round(L.correct / total * 100);
    var u = unitById(L.unitId);
    var nexts = L.items.slice(0, 4);
    return '<div class="lesson">' +
      '<div class="lesson-body done-wrap">' +
      '<div class="done-emoji">' + (acc >= 80 ? '🎉' : '💪') + '</div>' +
      '<h2>' + (L.mode === 'unit' ? '레슨 완료!' : '복습 완료!') + '</h2>' +
      '<p class="sub">' + esc(u ? u.title : '') + ' · ' + (acc >= 80 ? '아주 잘하고 있어요' : '조금만 더 하면 돼요') + '</p>' +
      '<div class="done-stats">' +
      '<div class="done-stat xp"><b>+' + L.xp + '</b><span>XP</span></div>' +
      '<div class="done-stat acc"><b>' + acc + '%</b><span>정답률</span></div>' +
      '<div class="done-stat"><b>' + L.correct + '/' + total + '</b><span>맞힌 문제</span></div>' +
      '</div>' +
      '<div class="done-next"><h4>🧠 망각곡선이 이렇게 다시 물어봐요</h4><ul>' +
      nexts.map(function (it) {
        var st = state.items[it.id];
        return '<li><span class="th">' + esc(it.th) + '</span><span>' + (st ? nextLabel(st) : '-') + '</span></li>';
      }).join('') +
      '</ul><div style="font-size:11.5px;color:#4E7B93;margin-top:6px">맞히면 10분 → 1일 → 3일 → 7일 → 14일 → 30일로 간격이 늘어나요.</div></div>' +
      '<button class="btn wide" id="goReview">복습·기억력 탭 보기</button>' +
      '<button class="btn wide ghost" id="goHome" style="margin-top:8px">홈으로</button>' +
      '</div></div>';
  }

  /* ---------- 복습 세션 ---------- */
  function startReview() {
    var due = dueItems();
    if (!due.length) { toast('지금은 복습할 표현이 없어요.'); route('review'); return; }
    var items = due.slice(0, 8).map(function (id) { return ITEMS[id]; });
    startLesson('review', items[0].unitId, items);
  }

  /* ---------- 키보드(데스크톱) ---------- */
  function onKey(e) {
    if (!L || L.phase !== 'quiz') return;
    var fb = $('#feedback');
    if (fb && fb.classList.contains('show')) {
      if (e.key === 'Enter' || e.key === ' ') {
        var b = $('#fbNext');
        if (b) { e.preventDefault(); b.click(); }
      }
      return;
    }
    var n = parseInt(e.key, 10);
    if (n >= 1 && n <= 6) {
      var opts = $$('.option');
      if (opts[n - 1]) opts[n - 1].click();
    }
  }

  /* ---------- 초기화 ---------- */
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    function go() { navigator.serviceWorker.register('sw.js').catch(function () { }); }
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go);
  }

  function boot() {
    renderTopbar();
    renderTabbar();
    route('learn');
    loadVoices();
    registerSW();
    if (window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
    document.addEventListener('keydown', onKey);
  }

  // 테스트·디버그용 (읽기 전용)
  window.__thai = {
    get state() { return state; },
    get lesson() { return L; },
    get audio() { return curAudio ? { src: curAudio.src, t: curAudio.currentTime, paused: curAudio.paused, rate: curAudio.playbackRate } : null; },
    ITEMS: ITEMS,
    retentionOf: function (id) { return retention(state.items[id]); },
    due: dueItems
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
