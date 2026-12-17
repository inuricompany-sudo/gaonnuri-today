/* =============================================================
   가온누리 전자계약 — 문서 가져오기 (사진·PDF → 편집 가능한 문서)
   · 양식 편집기(editor.js) 안에서만 엽니다.
   · 사진은 브라우저에서 크기를 줄여 Apps Script `ocr` 로 보내고,
     서버가 Gemini 로 글자를 읽어 HTML 로 돌려줍니다.
   · PDF 는 글자층이 있으면 그 자리에서 뽑고, 스캔 쪽은 그림으로 그려 OCR 합니다.
   · 읽은 결과는 A4 페이지 높이에 맞춰 자동으로 나눠 편집기에 넣습니다.
   ============================================================= */
var EsignOcr = (function () {
  var MAX_SIDE = 1700;          // 사진 긴 변(px) — 이보다 크면 줄입니다
  var JPEG_Q = 0.85;
  var MAX_PAGES = 20;           // 한 번에 올릴 수 있는 쪽 수
  var PARALLEL = 2;             // 동시에 읽는 쪽 수
  var A4_LIMIT = 968;           // A4 본문 높이(1123 - 64 - 72)에서 여유를 뺀 값

  var S = { items: [], running: false, host: null, seq: 0 };

  function esc_(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ce_(html) {
    var t = document.createElement('template');
    t.innerHTML = String(html).trim();
    return t.content.firstElementChild;
  }
  function q(id) { return document.getElementById(id); }
  function toast_(m) { if (window.toast) window.toast(m); }
  function plain_(html) {
    return String(html || '').replace(/<br\s*\/?>/gi, ' ').replace(/<\/(p|tr|h1|h2|h3|li|table)>/gi, ' ')
      .replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  }
  function errText_(e) {
    var c = String((e && (e.code || e.message)) || '');
    if (/forbidden|unauthorized/.test(c)) return '권한을 확인해 주세요';
    if (/too_large/.test(c)) return '사진이 너무 커요 — 더 작게 찍어 주세요';
    if (/bad_type/.test(c)) return '이 파일은 읽을 수 없어요';
    if (/gemini_key|ocr_failed|server_error/.test(c)) return '글자 읽기 서버가 응답하지 않았어요';
    if (/Failed to fetch|network|Load failed/i.test(c)) return '인터넷 연결을 확인해 주세요';
    return '글자를 읽지 못했어요';
  }

  /* ── 열기·닫기 ───────────────────────────────────────────── */
  function open() {
    if (!window.isAdmin || !window.isAdmin()) return;
    if (q('ocrSheet')) return;
    S.items = []; S.running = false; S.seq = 0;
    var host = ce_(
      '<div class="sheet ocr-sheet" id="ocrSheet"><div class="panel ocr-panel">' +
      '<div class="ocr-head"><div class="ocr-ttl">📷 문서 가져오기</div>' +
      '<button class="btn gray sm" id="ocrClose">닫기</button></div>' +
      '<div class="ocr-sub muted small">사진을 찍거나 파일을 올리면 글자를 읽어 편집할 수 있는 문서로 만들어 드려요.</div>' +
      '<div class="ocr-picks">' +
      '<button class="ocr-pick" id="ocrBtnCam"><span>📷</span><b>사진 찍기</b><i>휴대폰 카메라</i></button>' +
      '<button class="ocr-pick" id="ocrBtnImg"><span>🖼</span><b>이미지 선택</b><i>사진·캡처</i></button>' +
      '<button class="ocr-pick" id="ocrBtnPdf"><span>📄</span><b>PDF 파일</b><i>문서·스캔본</i></button>' +
      '</div>' +
      '<div class="ocr-note muted small">여러 장을 한 번에 고를 수 있어요 · 한 번에 ' + MAX_PAGES + '쪽까지</div>' +
      '<div class="ocr-list" id="ocrList"></div>' +
      '<div class="ocr-foot"><div class="ocr-status" id="ocrStatus"></div>' +
      '<div class="ocr-acts" id="ocrActs"></div></div>' +
      '<input type="file" accept="image/*" capture="environment" id="ocrFCam" hidden>' +
      '<input type="file" accept="image/*" multiple id="ocrFImg" hidden>' +
      '<input type="file" accept="application/pdf,.pdf" multiple id="ocrFPdf" hidden>' +
      '</div></div>');
    document.body.appendChild(host);
    S.host = host;

    host.querySelector('#ocrClose').addEventListener('click', close);
    host.addEventListener('click', function (e) { if (e.target === host) close(); });
    host.querySelector('#ocrBtnCam').addEventListener('click', function () { q('ocrFCam').click(); });
    host.querySelector('#ocrBtnImg').addEventListener('click', function () { q('ocrFImg').click(); });
    host.querySelector('#ocrBtnPdf').addEventListener('click', function () { q('ocrFPdf').click(); });
    ['ocrFCam', 'ocrFImg', 'ocrFPdf'].forEach(function (id) {
      q(id).addEventListener('change', function (e) {
        /* 주의: input.value = '' 를 먼저 하면 같은 FileList 가 비어 버립니다 — 배열로 복사한 뒤 비웁니다 */
        var f = Array.prototype.slice.call(e.target.files || []);
        e.target.value = '';
        if (f.length) addFiles(f);
      });
    });
    /* 끌어다 놓기 (PC) */
    host.addEventListener('dragover', function (e) { e.preventDefault(); host.classList.add('ocr-drop'); });
    host.addEventListener('dragleave', function (e) { if (e.target === host) host.classList.remove('ocr-drop'); });
    host.addEventListener('drop', function (e) {
      e.preventDefault(); host.classList.remove('ocr-drop');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
    });
    render();
  }
  function close() {
    if (S.host) { S.host.remove(); S.host = null; }
    S.items = []; S.running = false;
  }

  /* ── 파일 받기 ───────────────────────────────────────────── */
  function addFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    var room = MAX_PAGES - S.items.length;
    if (room <= 0) { toast_('한 번에 ' + MAX_PAGES + '쪽까지 올릴 수 있어요'); return; }
    var skipped = 0;
    list.forEach(function (f) {
      if (room <= 0) { skipped++; return; }
      var isPdf = /^application\/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name || '');
      var isImg = /^image\//i.test(f.type) || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(f.name || '');
      if (isPdf) { room--; addPdf(f); return; }
      if (isImg) { room--; addImage(f); return; }
      skipped++;
    });
    if (skipped) toast_('사진과 PDF만 올릴 수 있어요');
    render();
  }

  function addImage(file) {
    S.seq++;
    var it = {
      kind: 'img', label: file.name && !/^image\./i.test(file.name) ? file.name : ('사진 ' + S.seq),
      status: 'wait', html: '', thumb: '', data: '', mime: '', retries: 0
    };
    S.items.push(it);
    render();
    shrinkImage(file).then(function (out) {
      it.data = out.data; it.mime = out.mime; it.thumb = out.thumb;
      it.status = 'pending'; render(); run();
    }).catch(function () {
      it.status = 'fail'; it.err = '사진을 읽지 못했어요 — 다른 사진으로 해주세요'; render();
    });
  }

  function addPdf(file) {
    var rd = new FileReader();
    rd.onload = function () {
      var task;
      try {
        task = pdfjsLib.getDocument({ data: new Uint8Array(rd.result) });
      } catch (e) {
        var bad = { kind: 'pdf', label: file.name || 'PDF', status: 'fail', err: 'PDF를 열지 못했어요', html: '' };
        S.items.push(bad); render(); return;
      }
      task.promise.then(function (pdf) {
        var room = Math.max(0, MAX_PAGES - S.items.length);
        var n = Math.min(pdf.numPages, room);
        if (!n) { toast_('한 번에 ' + MAX_PAGES + '쪽까지 올릴 수 있어요'); return; }
        var pages = [];
        for (var p = 1; p <= n; p++) {
          var it = { kind: 'pdf', label: (file.name || 'PDF') + ' · ' + p + '/' + pdf.numPages + '쪽', status: 'wait', html: '', thumb: '', pageNo: p, pdf: pdf, data: '', mime: '' };
          S.items.push(it); pages.push(it);
        }
        render();
        var chain = Promise.resolve();
        pages.forEach(function (it) {
          chain = chain.then(function () { return preparePdfPage(it); })
            .then(function () { render(); });
        });
        chain.then(function () { run(); });
      }).catch(function () {
        S.items.push({ kind: 'pdf', label: file.name || 'PDF', status: 'fail', err: 'PDF를 열지 못했어요', html: '' });
        render();
      });
    };
    rd.onerror = function () {
      S.items.push({ kind: 'pdf', label: file.name || 'PDF', status: 'fail', err: '파일을 읽지 못했어요', html: '' });
      render();
    };
    rd.readAsArrayBuffer(file);
  }

  /* PDF 한 쪽: 글자층을 먼저 뽑아 둔 다음(대체용), 그림으로 그려 OCR 대기 */
  function preparePdfPage(it) {
    return it.pdf.getPage(it.pageNo).then(function (page) {
      it.page = page;
      return page.getTextContent({ normalizeWhitespace: true }).then(function (tc) {
        var t = pdfTextToHtml(tc, page);
        if (t) it.pdfHtml = t;          // OCR 이 실패하면 이 글자를 대신 씁니다
      }, function () { });
    }).then(function () {
      return renderPdfImage(it);        // 제목·표 구조를 살리려고 그림으로도 읽습니다
    }).catch(function () {
      if (it.pdfHtml) { it.html = it.pdfHtml; it.src = 'pdf'; it.status = 'done'; return; }
      it.status = 'fail'; it.err = 'PDF 쪽을 읽지 못했어요';
    });
  }

  function renderPdfImage(it) {
    if (!it.page) { it.status = 'fail'; it.err = 'PDF 쪽을 열지 못했어요'; return; }
    var vp0 = it.page.getViewport({ scale: 1 });
    var k = Math.min(2.1, MAX_SIDE / Math.max(vp0.width, vp0.height));
    var vp = it.page.getViewport({ scale: Math.max(1.2, k) });
    var cv = document.createElement('canvas');
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    var cx = cv.getContext('2d');
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    return it.page.render({ canvasContext: cx, viewport: vp }).promise.then(function () {
      var url = cv.toDataURL('image/jpeg', JPEG_Q);
      var m = url.match(/^data:(image\/[a-z]+);base64,(.*)$/);
      it.data = m ? m[2] : ''; it.mime = 'image/jpeg';
      it.thumb = shrinkCanvas(cv, 120);
      it.status = 'pending';
    }).catch(function () {
      it.status = 'fail'; it.err = 'PDF 쪽을 읽지 못했어요';
    });
  }

  /* PDF 글자층 → HTML (제목·문단, 줄바꿈 이어 붙이기) */
  function pdfTextToHtml(tc, page) {
    var items = (tc.items || []).filter(function (i) { return i.str && i.str.trim(); });
    if (!items.length) return '';
    var vp = page.getViewport({ scale: 1 });
    var lines = [];
    items.forEach(function (i) {
      var x = i.transform[4], y = i.transform[5];
      var hgt = Math.abs(i.height || i.transform[3] || 10) || 10;
      var ln = null;
      for (var k = 0; k < lines.length; k++) {
        if (Math.abs(lines[k].y - y) <= Math.max(2.5, hgt * 0.42)) { ln = lines[k]; break; }
      }
      if (!ln) { ln = { y: y, h: hgt, parts: [] }; lines.push(ln); }
      ln.h = Math.max(ln.h, hgt);
      ln.parts.push({ x: x, w: i.width || 0, s: i.str });
    });
    lines.sort(function (a, b) { return b.y - a.y; });
    lines.forEach(function (l) {
      l.parts.sort(function (a, b) { return a.x - b.x; });
      var s = '', end = null;
      /* PDF 는 낱자·낱말 단위로 쪼개져 와서 띄어쓰기가 빠집니다 — 글자 사이 간격이
         글자 높이의 12%를 넘으면 띄어쓰기로 봅니다(실측: 11pt 글꼴에서 공백 2.1pt). */
      var spaceGap = Math.max(0.7, l.h * 0.12);
      l.parts.forEach(function (p) {
        if (end != null && p.x - end > spaceGap && !/\s$/.test(s) && !/^\s/.test(p.s)) s += ' ';
        s += p.s; end = p.x + (p.w || 0);
      });
      l.text = s.replace(/[ \t]+/g, ' ').trim();
      l.left = l.parts[0].x;
      l.right = end || (l.parts[0].x + (l.parts[0].w || 0));
    });
    lines = lines.filter(function (l) { return l.text; });
    if (!lines.length) return '';
    var hs = lines.map(function (l) { return l.h; }).sort(function (a, b) { return a - b; });
    var med = hs[Math.floor(hs.length / 2)] || 10;
    var left = Math.min.apply(null, lines.map(function (l) { return l.left; }));
    var out = [], para = '', last = null, usedH1 = false;
    function flushPara() {
      if (para) { out.push('<p>' + esc_(para) + '</p>'); para = ''; }
    }
    lines.forEach(function (l) {
      var big = l.h > med * 1.28 && l.text.length <= 46;
      var center = (l.left + l.right) / 2;
      var isCenter = Math.abs(center - vp.width / 2) < vp.width * 0.06;
      if (big) {
        flushPara();
        if (!usedH1 && l.h >= med * 1.6) { out.push('<h1>' + esc_(l.text) + '</h1>'); usedH1 = true; }
        else out.push('<h2>' + esc_(l.text) + '</h2>');
        last = null;
        return;
      }
      var wrapped = last && (last.right > vp.width * 0.72) && Math.abs(l.left - left) < 16 && !isCenter;
      if (wrapped) para += (para ? ' ' : '') + l.text;
      else { flushPara(); para = l.text; }
      last = l;
    });
    flushPara();
    return out.join('\n');
  }

  /* 사진 줄이기(긴 변 MAX_SIDE, 흰 배경에 그려 JPEG) */
  function shrinkImage(file) {
    return new Promise(function (resolve, reject) {
      var rd = new FileReader();
      rd.onerror = function () { reject(new Error('read')); };
      rd.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('image')); };
        img.onload = function () {
          try {
            var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
            var k = Math.min(1, MAX_SIDE / Math.max(w, h));
            var cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
            var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
            var cx = cv.getContext('2d');
            cx.fillStyle = '#fff'; cx.fillRect(0, 0, cw, ch);
            cx.drawImage(img, 0, 0, cw, ch);
            var url = cv.toDataURL('image/jpeg', JPEG_Q);
            var m = url.match(/^data:(image\/[a-z]+);base64,(.*)$/);
            resolve({ mime: 'image/jpeg', data: m ? m[2] : '', thumb: shrinkCanvas(cv, 120) });
          } catch (e) { reject(e); }
        };
        img.src = rd.result;
      };
      rd.readAsDataURL(file);
    });
  }
  function shrinkCanvas(cv, w) {
    try {
      var k = Math.min(1, w / Math.max(cv.width, cv.height));
      var c2 = document.createElement('canvas');
      c2.width = Math.max(1, Math.round(cv.width * k));
      c2.height = Math.max(1, Math.round(cv.height * k));
      c2.getContext('2d').drawImage(cv, 0, 0, c2.width, c2.height);
      return c2.toDataURL('image/jpeg', 0.6);
    } catch (e) { return ''; }
  }

  /* ── 읽기(OCR) ───────────────────────────────────────────── */
  function run() {
    if (S.running) return;
    var pend = S.items.filter(function (i) { return i.status === 'pending'; });
    if (!pend.length) { updateStatus(); return; }
    S.running = true;
    pump();
  }
  function pump() {
    var busy = S.items.filter(function (i) { return i.status === 'reading'; }).length;
    var slot = PARALLEL - busy;
    var pend = S.items.filter(function (i) { return i.status === 'pending'; });
    if (slot > 0 && pend.length) {
      pend.slice(0, slot).forEach(function (it) {
        it.status = 'reading'; renderRow(it); updateStatus();
        ocrItem(it).then(function () {
          it.status = 'done';
        }).catch(function (e) {
          if (it.pdfHtml) { it.html = it.pdfHtml; it.src = 'pdf'; it.status = 'done'; }   // 글자층으로 대신
          else { it.status = 'fail'; it.err = errText_(e); }
        }).then(function () {
          renderRow(it); updateStatus();
          var more = S.items.some(function (i) { return i.status === 'pending'; });
          if (more) pump(); else if (!S.items.some(function (i) { return i.status === 'reading'; })) { S.running = false; updateStatus(); }
        });
      });
      return;
    }
    if (!busy) { S.running = false; }
    updateStatus();
  }
  function ocrItem(it) {
    if (!it.data) return Promise.reject(new Error('no_data'));
    /* v7: 읽은 원본·파일명을 서버에 함께 보내 학습 자료(홍대리 측 자체 OCR 비교)에 남깁니다 */
    return window.api({
      action: 'ocr', sid: window.SID, mime: it.mime || 'image/jpeg', data: it.data, quality: !!it.quality,
      name: it.label || '', kind: it.kind || '',
      page: it.pageNo || 1, pages: it.pdf ? (it.pdf.numPages || 1) : 1
    })
      .then(function (r) {
        if (!r || !r.ok) { var e = new Error((r && r.error) || 'fail'); e.code = (r && r.error) || 'fail'; throw e; }
        var html = window.CustomDoc ? CustomDoc.sanitize(r.html || '') : String(r.html || '');
        if (!plain_(html)) { var e2 = new Error('empty'); e2.code = 'empty'; throw e2; }
        it.html = html; it.model = r.model || '';
      });
  }
  function retry(it) {
    it.err = ''; it.src = '';
    it.retries = (it.retries || 0) + 1;
    it.quality = it.retries >= 2;        // 두 번째부터는 정확도 우선 모델
    if (!it.data && it.page) {
      it.status = 'wait'; render();
      renderPdfImage(it).then(function () { if (it.status === 'pending') run(); render(); updateStatus(); });
      return;
    }
    if (!it.data) return;
    it.status = 'pending'; render(); run();
  }

  /* ── 화면 ─────────────────────────────────────────────── */
  function render() {
    var box = q('ocrList');
    if (!box) return;
    if (!S.items.length) {
      box.innerHTML = '<div class="ocr-empty">아직 올린 문서가 없습니다.<br>위에서 사진을 찍거나 파일을 골라 주세요.</div>';
      updateStatus(); return;
    }
    box.innerHTML = S.items.map(function (it, i) {
      return '<div class="ocr-row" data-i="' + i + '">' +
        (it.thumb ? '<img class="th" src="' + it.thumb + '" alt="">' : '<span class="th"></span>') +
        '<div class="rn"><b>' + esc_(it.label || ('문서 ' + (i + 1))) + '</b><small>' + esc_(snip_(it)) + '</small></div>' +
        chip_(it) +
        '<button class="x" data-x="' + i + '" title="빼기">✕</button>' +
        '</div>';
    }).join('');
    box.querySelectorAll('[data-x]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = Number(b.getAttribute('data-x'));
        S.items.splice(i, 1); render();
      });
    });
    box.querySelectorAll('[data-retry]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = Number(b.getAttribute('data-retry'));
        if (S.items[i]) retry(S.items[i]);
      });
    });
    updateStatus();
  }
  function renderRow(it) {
    var box = q('ocrList');
    if (!box) return;
    var i = S.items.indexOf(it);
    if (i < 0) return;
    var row = box.querySelector('.ocr-row[data-i="' + i + '"]');
    if (!row) { render(); return; }
    var small = row.querySelector('small');
    if (small) small.textContent = snip_(it);
    var st = row.querySelector('.st');
    if (st) st.outerHTML = chip_(it);
  }
  function chip_(it) {
    if (it.status === 'wait') return '<span class="st wait">대기</span>';
    if (it.status === 'pending' || it.status === 'reading') return '<span class="st read"><span class="ocr-spin"></span>읽는 중</span>';
    if (it.status === 'done') return '<span class="st done">' + (it.src === 'pdf' ? 'PDF 글자' : '완료') + '</span>';
    return '<button class="again" data-retry="' + S.items.indexOf(it) + '">다시</button>';
  }
  function snip_(it) {
    if (it.status === 'fail') return it.err || '읽지 못했어요';
    var t = plain_(it.html);
    if (t) return t.slice(0, 90);
    if (it.status === 'reading') return '글자를 읽고 있어요…';
    if (it.kind === 'pdf' && it.status === 'wait') return 'PDF 쪽을 준비하고 있어요…';
    return '올린 파일을 준비하고 있어요…';
  }

  function updateStatus() {
    var st = q('ocrStatus'), acts = q('ocrActs');
    if (!st || !acts) return;
    var total = S.items.length;
    var done = S.items.filter(function (i) { return i.status === 'done'; }).length;
    var fail = S.items.filter(function (i) { return i.status === 'fail'; }).length;
    var reading = S.items.filter(function (i) { return i.status === 'reading' || i.status === 'pending' || i.status === 'wait'; }).length;
    st.className = 'ocr-status';
    if (!total) st.textContent = '사진이나 PDF를 올려 주세요.';
    else if (reading) st.innerHTML = '<span class="ocr-spin"></span>문서 글자를 읽고 있어요… (' + done + '/' + total + '쪽)';
    else if (done) st.textContent = done + '쪽을 읽었어요. 어디에 넣을까요?' + (fail ? ' (' + fail + '쪽은 읽지 못했어요)' : '');
    else if (fail) { st.className = 'ocr-status err'; st.textContent = '글자를 읽지 못했어요. [다시]를 눌러 보세요.'; }

    var h = '';
    if (done) {
      h = '<button class="btn" id="ocrFill">새 문서로 채우기</button>' +
        '<button class="btn gray" id="ocrHere">현재 위치에 넣기</button>';
    }
    if (total && !reading) h += '<button class="btn ghost sm" id="ocrClear">비우기</button>';
    if (acts.innerHTML !== h) {
      acts.innerHTML = h;
      var f = q('ocrFill'); if (f) f.addEventListener('click', fillNew);
      var a = q('ocrHere'); if (a) a.addEventListener('click', insertHere);
      var c = q('ocrClear'); if (c) c.addEventListener('click', function () { S.items = []; render(); });
    }
    Array.prototype.forEach.call(acts.querySelectorAll('button'), function (b) {
      if (b.id === 'ocrFill' || b.id === 'ocrHere') b.disabled = !done;
    });
  }

  /* ── 넣기 ─────────────────────────────────────────────── */
  function doneHtml() {
    return S.items.filter(function (i) { return i.status === 'done' && plain_(i.html); })
      .map(function (i) { return i.html; });
  }
  function fillNew() {
    var parts = doneHtml();
    if (!parts.length) return;
    if (!window.EsignEditor || !EsignEditor.ocrInsertPages) { toast_('편집기를 새로 고친 뒤 다시 해주세요'); return; }
    var pages = [];
    parts.forEach(function (h) {
      paginate(h).forEach(function (p) { if (p) pages.push(p); });
    });
    if (pages.length > 30) { pages = pages.slice(0, 30); toast_('30쪽까지만 넣었어요'); }
    if (EsignEditor.ocrInsertPages(pages)) {
      close();
      toast_(pages.length + '쪽 문서로 만들었어요 — 내용을 고쳐 저장해 주세요');
    }
  }
  function insertHere() {
    var parts = doneHtml();
    if (!parts.length) return;
    if (!window.EsignEditor || !EsignEditor.ocrInsertHtml) { toast_('편집기를 새로 고친 뒤 다시 해주세요'); return; }
    if (EsignEditor.ocrInsertHtml(parts.join('\n<p><br></p>\n'))) {
      close();
      toast_('읽은 내용을 커서 위치에 넣었어요');
    }
  }

  /* ── A4 페이지 높이에 맞춰 나누기 ───────────────────────── */
  function paginate(html) {
    var host = ce_('<div class="cw-page"><div class="cw-body"></div></div>');
    host.style.cssText = 'position:fixed;left:-20000px;top:0;width:794px;height:auto;min-height:0;visibility:hidden;padding:64px 56px 72px;box-sizing:border-box;';
    document.body.appendChild(host);
    var body = host.querySelector('.cw-body');
    body.style.minHeight = '0';

    var src = document.createElement('div');
    src.innerHTML = html || '';
    Array.prototype.slice.call(src.childNodes).forEach(function (nd) {
      if (nd.nodeType === 8) return;
      if (nd.nodeType === 3 && !String(nd.nodeValue || '').trim()) return;
      body.appendChild(nd);
    });

    /* 한 덩어리(표)가 한 쪽보다 크면 행을 여러 덩어리로 나눠 두고 다시 잰다 */
    var hostTop = host.getBoundingClientRect().top;
    Array.prototype.slice.call(body.children).forEach(function (el) {
      if (el.tagName !== 'TABLE') return;
      var h = el.getBoundingClientRect().height;
      if (h <= A4_LIMIT) return;
      var parts = splitTable(el, Math.ceil(h / A4_LIMIT));
      var frag = document.createDocumentFragment();
      parts.forEach(function (p) { frag.appendChild(p); });
      body.replaceChild(frag, el);
    });

    var items = Array.prototype.slice.call(body.childNodes);
    var rects = items.map(function (k) { return k.getBoundingClientRect ? k.getBoundingClientRect() : null; });
    var base = rects.length && rects[0] ? rects[0].top - hostTop : 0;

    var pages = [], cur = document.createElement('div'), pageStart = 0;
    items.forEach(function (k, i) {
      var r = rects[i];
      if (!r) { cur.appendChild(k); return; }
      var top = r.top - hostTop - base, bottom = r.bottom - hostTop - base;
      if (bottom - pageStart > A4_LIMIT && cur.childNodes.length) {
        /* 제목만 남은 쪽이 되지 않게, 쪽 마지막의 제목은 다음 쪽으로 넘깁니다 */
        var carry = null, last = cur.lastElementChild;
        if (last && /^(H1|H2|H3)$/.test(last.tagName) && cur.children.length > 1) {
          carry = last;
          cur.removeChild(last);
        }
        pages.push(cur.innerHTML);
        cur = document.createElement('div');
        pageStart = top - (carry ? 46 : 0);
        if (carry) cur.appendChild(carry);
      }
      cur.appendChild(k);
    });
    if (cur.innerHTML.trim()) pages.push(cur.innerHTML);
    host.remove();
    return pages.filter(function (p) { return String(p || '').trim(); });
  }

  /* 표를 행 단위로 n덩어리로 나눕니다(머리글 줄은 덩어리마다 반복) */
  function splitTable(tbl, n) {
    var head = tbl.querySelector('thead');
    var rows = Array.prototype.slice.call(tbl.querySelectorAll('tr')).filter(function (tr) {
      return !(head && head.contains(tr));
    });
    if (rows.length < 2) return [tbl];
    n = Math.max(2, Math.min(n, rows.length));
    var per = Math.ceil(rows.length / n);
    var out = [];
    for (var i = 0; i < rows.length; i += per) {
      var part = tbl.cloneNode(false);
      if (head) part.appendChild(head.cloneNode(true));
      var tb = document.createElement('tbody');
      rows.slice(i, i + per).forEach(function (tr) { tb.appendChild(tr.cloneNode(true)); });
      part.appendChild(tb);
      out.push(part);
    }
    return out;
  }

  return { open: open, close: close, paginate: paginate };
})();
