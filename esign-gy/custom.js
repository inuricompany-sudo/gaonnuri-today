/* =============================================================
   가온누리 전자계약 — 워드형(커스텀) 양식 문서 렌더러 (수신자·미리보기·PDF)
   · app.js 보다 먼저 읽히고, 실제 동작은 app.js 의 전역(S · CT · fieldEls ·
     updateBar · openSignPad ...)을 그대로 씁니다.
   · 양식 JSON: { v:1, name, desc, pages:[html,...] }
   · 필드 마커(편집기가 넣습니다)
       <span class="fm fm-auto" data-var="이름">...</span>
       <span class="fm fm-chk" data-fid="c1" data-label="동의" data-req="1" data-def="0">
       <span class="fm fm-in" data-fid="t1" data-ph="성명" data-lines="1" data-w="160" data-req="1">
       <span class="fm fm-sign" data-fid="s1" data-label="계약자 서명" data-w="180" data-h="72" data-req="1" data-all="1">
   ============================================================= */
var CustomDoc = (function () {
  var A4W = 794, A4H = 1123;
  var STD = ['이름', '연락처', '주소', '생년월일', '시작일', '종료일', '기간', '금액', '작성일'];

  function esc_(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

  function has(ct) {
    return !!(ct && ct.template && (
      (window.OverlayDoc && OverlayDoc.isOverlay(ct.template)) ||
      (ct.template.pages && ct.template.pages.length)));
  }
  function isOv(doc) { return !!(window.OverlayDoc && OverlayDoc.isOverlay(doc)); }
  /* 저장 전 안전 정리 — 스크립트·이벤트 속성 제거 (관리자만 저장하지만 방어) */
  function sanitize(html) {
    var d = document.createElement('div');
    d.innerHTML = String(html == null ? '' : html);
    d.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,textarea,button').forEach(function (n) {
      var tag = n.tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'button') { n.replaceWith(document.createTextNode(n.value || n.textContent || '')); return; }
      n.remove();
    });
    Array.prototype.forEach.call(d.querySelectorAll('*'), function (n) {
      Array.prototype.slice.call(n.attributes).forEach(function (a) {
        var nm = a.name.toLowerCase(), v = String(a.value || '');
        if (nm.indexOf('on') === 0) n.removeAttribute(a.name);
        else if ((nm === 'href' || nm === 'src' || nm === 'srcset') && /^\s*javascript:/i.test(v)) n.removeAttribute(a.name);
        else if (nm === 'srcdoc') n.removeAttribute(a.name);
        else if (nm === 'contenteditable') n.removeAttribute(a.name);
      });
      if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); }
    });
    return d.innerHTML;
  }

  /* 양식 안에서 쓰인 자동입력 변수 목록 */
  function varsOf(doc) {
    if (isOv(doc)) return OverlayDoc.autoVars(doc);
    var out = [];
    ((doc && doc.pages) || []).forEach(function (h) {
      var d = document.createElement('div');
      d.innerHTML = String(h || '');
      d.querySelectorAll('.fm-auto').forEach(function (n) {
        var v = String(n.getAttribute('data-var') || '').trim();
        if (v && out.indexOf(v) < 0) out.push(v);
      });
      var m = String(h || '').match(/\{\{\s*([^{}]{1,20})\s*\}\}/g) || [];
      m.forEach(function (t) {
        var v = t.replace(/[{}]/g, '').trim();
        if (v && out.indexOf(v) < 0) out.push(v);
      });
    });
    return out;
  }

  /* 문서에서 필드 정의 추출 — app.js 의 FIELDS 자리에 그대로 넣습니다 */
  function fields(doc) {
    if (isOv(doc)) return OverlayDoc.fields(doc);
    if (doc && doc._fields) return doc._fields;
    var out = [], i = 0;
    ((doc && doc.pages) || []).forEach(function (h, pi) {
      var d = document.createElement('div');
      d.innerHTML = String(h || '');
      d.querySelectorAll('.fm-chk,.fm-in,.fm-sign').forEach(function (n) {
        var t = n.classList.contains('fm-chk') ? 'check' : (n.classList.contains('fm-in') ? 'text' : 'sign');
        var id = n.getAttribute('data-fid');
        if (!id) return;
        out.push({
          id: id, t: t, req: n.getAttribute('data-req') === '1',
          label: n.getAttribute('data-label') || '', p: pi + 1,
          y: i * 10, x: 0, i: i, all: n.getAttribute('data-all') !== '0',
          lines: Number(n.getAttribute('data-lines') || 1),
          w: Number(n.getAttribute('data-w') || 0), h: Number(n.getAttribute('data-h') || 0)
        });
        i++;
      });
    });
    if (doc) { try { doc._fields = out; } catch (e) { } }
    return out;
  }

  function autoValue(v, ct) {
    var pf = (ct && ct.prefill) || {};
    if (pf[v] != null && String(pf[v]) !== '') return String(pf[v]);
    var s = String(v || '');
    switch (s) {
      case '이름': case '성명': return ct.name || '';
      case '연락처': case '전화': case '휴대폰': return ct.phone || '';
      case '주소': return ct.address || '';
      case '생년월일': return ct.birth || '';
      case '시작일': case '계약시작': return ct.start || '';
      case '종료일': case '계약종료': return ct.end || '';
      case '기간': return (ct.start && ct.end) ? (ct.start + ' ~ ' + ct.end) : '';
      case '금액': return pf.amount || pf.total || '';
      case '작성일': return today();
    }
    return '';
  }

  /* ── 화면 그리기 ───────────────────────────────────────── */
  function pageElement(html, idx, total) {
    var wrap = document.createElement('div');
    wrap.className = 'cw-frame';
    wrap.appendChild(el_('<div class="cw-page"><div class="cw-body">' + sanitize(html) + '</div>' +
      '<div class="cw-brand">가온누리산후도우미</div><div class="cw-pnum">' + (idx + 1) + ' / ' + total + '</div></div>'));
    return wrap;
  }
  function el_(html) {
    var t = document.createElement('template');
    t.innerHTML = String(html).trim();
    return t.content.firstElementChild;
  }

  function renderInto(box, doc, opts) {
    opts = opts || {};
    var ct = opts.ct || window.CT || {};
    var ro = !!opts.ro;
    var S = window.S || { checks: {}, signs: {}, opts: {}, texts: {} };
    box.innerHTML = '';
    var pages = (doc && doc.pages) || [];
    var fmap = {};
    fields(doc).forEach(function (f) { fmap[f.id] = f; });
    pages.forEach(function (h, i) {
      var pe = pageElement(h, i, pages.length);
      box.appendChild(pe);
    });
    if (window.fieldEls) { /* app.js 의 fieldEls 에 이어 담습니다 */ }
    var fe = {};
    box.querySelectorAll('.fm-auto').forEach(function (n) {
      var v = autoValue(n.getAttribute('data-var'), ct);
      n.textContent = v || n.getAttribute('data-var') || '';
      n.title = n.textContent;
      if (!v) n.style.opacity = '.45';
    });
    box.querySelectorAll('.fm-chk').forEach(function (n) {
      var f = fmap[n.getAttribute('data-fid')];
      if (!f) { return; }
      var on = S.checks[f.id];
      if (on == null) on = n.getAttribute('data-def') === '1';
      if (opts.saved && S.checks[f.id] != null) on = S.checks[f.id];
      n.setAttribute('data-fid', f.id);
      n.innerHTML = '<span class="bx"></span><span class="lb">' + esc_(n.getAttribute('data-label') || '') + '</span>';
      n.classList.toggle('on', !!on);
      n.setAttribute('role', 'checkbox');
      n.setAttribute('aria-checked', on ? 'true' : 'false');
      if (ro) return;
      n.addEventListener('click', function () {
        S.checks[f.id] = !S.checks[f.id];
        n.classList.toggle('on', !!S.checks[f.id]);
        n.setAttribute('aria-checked', S.checks[f.id] ? 'true' : 'false');
        if (window.updateBar) window.updateBar();
      });
      fe[f.id] = n;
    });
    box.querySelectorAll('.fm-in').forEach(function (n) {
      var f = fmap[n.getAttribute('data-fid')];
      if (!f) return;
      var w = Number(n.getAttribute('data-w') || 0) || 150;
      var val = S.texts[f.id] || '';
      n.style.width = w + 'px';
      var ph = n.getAttribute('data-ph') || f.label || '';
      var multi = Number(n.getAttribute('data-lines') || 1) > 1;
      var inp = multi
        ? document.createElement('textarea')
        : document.createElement('input');
      inp.className = 'cw-in';
      if (!multi) inp.type = 'text';
      inp.placeholder = ph;
      inp.value = val;
      inp.readOnly = ro;
      inp.setAttribute('aria-label', ph || '입력');
      if (multi) { inp.rows = Number(n.getAttribute('data-lines') || 3); inp.style.height = (Number(n.getAttribute('data-lines') || 3) * 1.6) + 'em'; }
      inp.addEventListener('input', function () {
        S.texts[f.id] = inp.value;
        if (window.updateBar) window.updateBar();
      });
      n.innerHTML = '';
      n.appendChild(inp);
      fe[f.id] = n;
    });
    box.querySelectorAll('.fm-sign').forEach(function (n) {
      var f = fmap[n.getAttribute('data-fid')];
      if (!f) return;
      var w = Number(n.getAttribute('data-w') || 0) || 180;
      var h = Number(n.getAttribute('data-h') || 0) || 72;
      n.style.width = w + 'px'; n.style.height = h + 'px';
      var data = S.signs[f.id] || '';
      n.innerHTML = '<img alt="서명"' + (data ? ' src="' + data + '"' : '') + '>' +
        '<span class="sg-lb">' + esc_(n.getAttribute('data-label') || f.label || '서명') + '</span>';
      n.classList.toggle('on', !!data);
      n.setAttribute('role', 'button');
      if (ro) return;
      n.addEventListener('click', function () { if (window.openSignPad) window.openSignPad(f); });
      n.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (window.openSignPad) window.openSignPad(f); } });
      fe[f.id] = n;
    });
    window.fieldEls = fe;
    box.classList.toggle('ro', ro);
    layout(box);
  }

  /* 화면 폭에 맞춰 A4 페이지를 축소 (모바일·PC·미리보기 창) */
  function layout(root) {
    if (window.CT && isOv(window.CT.template)) { OverlayDoc.layout(root); return; }
    var scope = root || document;
    var box = (scope.querySelector && scope.querySelector('.cw-pages')) ||
      (scope === document ? document.querySelector('#pages.cw-pages') : scope);
    if (!box) return;
    var wrapEl = (scope.querySelector && scope.querySelector('#docwrap')) ||
      (scope === document ? document.getElementById('docwrap') : scope);
    var avail = Math.min((wrapEl ? wrapEl.clientWidth : window.innerWidth) - 20, 794);
    var zb = (root && root.querySelector ? root.querySelector('.zoom button.on') : null) || document.querySelector('.zoom button.on');
    var zoom = zb ? (parseFloat(zb.getAttribute('data-z')) || 1) : 1;
    var k = Math.max(0.28, Math.min(1, (avail / A4W) * zoom));
    box.querySelectorAll('.cw-frame').forEach(function (fr) {
      var page = fr.querySelector('.cw-page');
      if (!page) return;
      page.style.transformOrigin = 'top left';
      page.style.transform = 'scale(' + k + ')';
      fr.style.width = Math.round(A4W * k) + 'px';
      fr.style.height = Math.round(A4H * k) + 'px';
      fr.style.overflow = 'hidden';
    });
    if (box.classList && box.classList.contains('cw-pages')) box.style.width = Math.round(A4W * k) + 'px';
  }

  /* ── 수신자 작성 화면 ─────────────────────────────────── */
  function buildRecipient(opt) {
    opt = opt || {};
    var A = window.app, ct = window.CT, doc = ct && ct.template;
    if (isOv(doc)) return OverlayDoc.buildRecipient(opt);   // 서식(PDF·이미지) 위 오버레이 문서
    var DUO = window.DUO;
    var PREVIEW = !!window.PREVIEW;
    A.innerHTML = '';
    var top = el_('<header class="top">' +
      '<div class="tinfo"><div class="t1">' + (DUO ? '<span style="color:var(--brand)">' + window.STEP + '/' + window.STEPN + '</span> ' : '') +
      esc_(window.docTitle ? window.docTitle() : (ct.type || '')) + '</div>' +
      '<div class="t2">' + esc_(ct.name || '') + (ct.start || ct.end ? ' · ' + esc_(ct.start) + '~' + esc_(ct.end) : '') + '</div></div>' +
      '<div class="zoom"><button data-z="1" class="on">맞춤</button><button data-z="1.5">확대</button><button data-z="2.1">크게</button></div>' +
      '</header>');
    A.appendChild(top);
    var wrap = el_('<div class="docwrap" id="docwrap"><div class="pages cw-pages cw-doc" id="pages"></div></div>');
    A.appendChild(wrap);
    if (!PREVIEW) {
      var bar = el_('<div class="bottombar" id="bar">' +
        '<div class="prog"><div class="pl" id="pl">필수 입력 항목 <span>(0/0)</span></div><div class="pips" id="pips"></div></div>' +
        '<button id="nextBtn">입력 시작</button></div>');
      A.appendChild(bar);
    }
    renderInto(wrap.querySelector('#pages'), doc, { ct: ct, ro: PREVIEW });
    if (window.bindUi && !PREVIEW) window.bindUi();
    if (window.updateBar) window.updateBar();
    if (PREVIEW && window.REPLY_SIG_PAINT) {
      // 회신 확인: 저장된 서명/체크/글을 그대로 (renderInto 가 S 값을 이미 반영)
    }
    setTimeout(function () { layout(A); }, 60);   // v59: 지금 화면(미리보기·수신자) 안에서만 배율 계산
  }

  /* ── 완료 PDF: 화면 그대로 A4 1쪽 = 1페이지 ────────────── */
  function staticPage(pageEl) {
    var c = pageEl.cloneNode(true);
    c.style.transform = 'none';
    c.style.boxShadow = 'none';
    c.style.margin = '0';
    c.style.width = A4W + 'px';
    c.style.minHeight = A4H + 'px';
    c.querySelectorAll('.cw-in').forEach(function (inp) {
      var sp = document.createElement('span');
      sp.className = 'cw-static';
      var host = inp.parentNode;
      var w = parseFloat(String((host && host.style.width) || '').replace('px', '')) || 150;
      var cs = getComputedStyle(inp);
      var multi = inp.tagName === 'TEXTAREA';
      sp.style.cssText = 'display:inline-block;vertical-align:bottom;box-sizing:border-box;width:' + Math.max(20, w - 14) + 'px;' +
        'overflow:hidden;white-space:' + (multi ? 'pre-wrap' : 'nowrap') + ';text-overflow:ellipsis;' +
        'font-size:' + cs.fontSize + ';line-height:' + cs.lineHeight + ';color:#111;text-align:left;';
      sp.textContent = inp.value || '';
      if (!multi && sp.textContent) {
        var size = parseFloat(cs.fontSize) || 15;
        var cvx = document.createElement('canvas').getContext('2d');
        cvx.font = '500 ' + size + 'px ' + (cs.fontFamily || 'sans-serif');
        var tw = cvx.measureText(sp.textContent).width;
        if (tw > w - 14) sp.style.fontSize = Math.max(8, Math.floor(size * (w - 14) / tw)) + 'px';
      }
      inp.replaceWith(sp);
    });
    c.querySelectorAll('.sel,.flash').forEach(function (n) { n.classList.remove('sel', 'flash'); });
    return c;
  }
  function buildPdf() {
    if (window.CT && isOv(window.CT.template)) return OverlayDoc.buildPdf();
    var box = document.querySelector('#pages');
    if (!box) return Promise.reject(new Error('no_pages'));
    if (!window.html2canvas || !window.PDFLib) return Promise.reject(new Error('pdf_lib_missing'));
    var pages = Array.prototype.slice.call(box.querySelectorAll('.cw-page'));
    var host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-12000px;top:0;background:#fff;';
    document.body.appendChild(host);
    var pdf = null;
    var fonts = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
    return fonts.then(function () {
      return PDFLib.PDFDocument.create();
    }).then(function (d) {
      pdf = d;
      var chain = Promise.resolve();
      pages.forEach(function (pg, i) {
        chain = chain.then(function () {
          var st = staticPage(pg);
          host.appendChild(st);
          return html2canvas(st, { scale: 2, backgroundColor: '#ffffff', logging: false, useCORS: true, width: A4W, height: A4H })
            .then(function (cv) {
              st.remove();
              return pdf.embedPng(cv.toDataURL('image/png'));
            }).then(function (png) {
              var p = pdf.addPage([595.28, 841.89]);
              p.drawImage(png, { x: 0, y: 0, width: 595.28, height: 841.89 });
            });
        });
      });
      return chain;
    }).then(function () {
      host.remove();
      return pdf.saveAsBase64();
    }).catch(function (e) {
      host.remove();
      throw e;
    });
  }

  /* ── 양식 목록(관리자 화면에서 사용) ───────────────────── */
  function listTemplates() {
    return window.api({ action: 'listTemplates', sid: window.SID });
  }
  function getTemplate(id) {
    return window.api({ action: 'getTemplate', sid: window.SID, id: id });
  }

  return {
    has: has, sanitize: sanitize, vars: varsOf, fields: fields, autoValue: autoValue,
    renderInto: renderInto, buildRecipient: buildRecipient, layout: layout, buildPdf: buildPdf,
    listTemplates: listTemplates, getTemplate: getTemplate, pageHtml: sanitize,
    STD_VARS: STD, A4W: A4W, A4H: A4H
  };
})();
