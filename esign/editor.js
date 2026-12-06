/* =============================================================
   가온누리 전자계약 — 워드형 양식 편집기 (관리자 전용 화면)
   · A4 페이지 + 워드 스타일 툴바
   · 전자계약 필드(자동입력·체크박스·글쓰기·서명란)를 커서 위치에 삽입
   · 저장은 Apps Script(saveTemplate) — 서버에서도 관리자만 허용
   ============================================================= */
var EsignEditor = (function () {
  var ST = { id: '', name: '', desc: '', pages: [], dirty: false, sel: null, selType: '' };
  var lastRange = null;
  var STD = CustomDoc.STD_VARS;

  function esc_(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fid_() { return 'f' + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 5); }
  function body() { return document.getElementById('adminbody'); }
  function toast_(m) { if (window.toast) window.toast(m); }

  /* ── 목록 화면 ─────────────────────────────────────────── */
  function openList() {
    if (!window.isAdmin()) return;           // 관리자 화면에서만 열립니다(서버에서도 검사)
    var b = body();
    b.innerHTML = '<div class="wrap"><div class="card">' +
      '<div class="edhead"><h2 style="margin:0">📝 양식 만들기 / 편집</h2>' +
      '<button class="btn gray" id="edNewOv">+ 서식 위에 만들기</button>' +
      '<button class="btn" id="edNew">+ 새 양식</button></div>' +
      '<div class="muted small" style="margin:6px 0 14px">워드처럼 문서를 쓰고, 자동입력·체크박스·글쓰기·서명란을 넣어 두면 그 양식으로 바로 서명 링크를 만들 수 있습니다. 이미 만든 서식(PDF·사진)이 있으면 <b>서식 위에 만들기</b>로 올려 칸 위에 바로 얹을 수 있습니다.</div>' +
      '<div id="edList"><div class="muted small">불러오는 중…</div></div>' +
      '<div style="margin-top:14px"><button class="btn ghost" id="edToList">문서 목록으로</button></div>' +
      '<input type="file" accept="application/pdf,image/*,.pdf" id="edOvFile" style="display:none">' +
      '</div></div>';
    b.querySelector('#edToList').addEventListener('click', function () { if (typeof refreshList === 'function') refreshList(); });
    b.querySelector('#edNew').addEventListener('click', function () { startNew(); });
    b.querySelector('#edNewOv').addEventListener('click', function () { b.querySelector('#edOvFile').click(); });
    b.querySelector('#edOvFile').addEventListener('change', function (e) {
      var f = Array.prototype.slice.call(e.target.files || [])[0];
      e.target.value = '';
      if (!f) return;
      if (window.OverlayDoc) OverlayDoc.openNew(f);
    });
    CustomDoc.listTemplates().then(function (r) {
      var box = document.getElementById('edList');
      if (!box) return;
      var list = (r && r.ok && r.list) || [];
      if (!list.length) { box.innerHTML = '<div class="muted">아직 저장한 양식이 없습니다. [+ 새 양식]으로 워드형 양식을, [+ 서식 위에 만들기]로 PDF·사진 서식을 만들어 보세요.</div>'; return; }
      var h = '<div class="edrows">';
      list.forEach(function (t) {
        h += '<div class="edrow" data-id="' + esc_(t.id) + '" data-name="' + esc_(t.name) + '">' +
          '<div class="r1"><b>' + esc_(t.name) + '</b>' +
          (t.mode === 'overlay' ? ' <span class="chip">서식</span>' : '') +
          (t.status && t.status !== '사용' ? ' <span class="chip wait">' + esc_(t.status) + '</span>' : '') +
          '<span class="muted small">' + esc_(t.updated || '') + '</span></div>' +
          '<div class="muted small r2">' + esc_(t.desc || '') + (t.vars && t.vars.length ? ' · 자동입력 ' + esc_(t.vars.join(', ')) : '') + '</div>' +
          '<div class="racts">' +
          '<button class="btn gray sm" data-act="edit">편집</button>' +
          '<button class="btn gray sm" data-act="copy">복제</button>' +
          '<button class="btn gray sm" data-act="prev">미리보기</button>' +
          '<button class="btn del sm" data-act="del">삭제</button>' +
          '</div></div>';
      });
      box.innerHTML = h + '</div>';
      box.querySelectorAll('.edrow').forEach(function (row) {
        var id = row.getAttribute('data-id');
        row.querySelectorAll('[data-act]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var act = btn.getAttribute('data-act');
            if (act === 'del') { delTemplate(id, row.getAttribute('data-name')); return; }
            loadTemplate(id, act);
          });
        });
      });
    }).catch(function () {
      var box = document.getElementById('edList');
      if (box) box.innerHTML = '<div class="muted">목록을 불러오지 못했습니다. 새로고침해 주세요.</div>';
    });
  }

  function loadTemplate(id, mode) {
    CustomDoc.getTemplate(id).then(function (r) {
      if (!r || !r.ok || !r.item) { toast_('양식을 불러오지 못했습니다'); return; }
      var it = r.item;
      var pages = (it.doc && it.doc.pages) || [];
      if (it.doc && it.doc.mode === 'overlay' && window.OverlayDoc) {
        if (mode === 'copy') { toast_('서식 양식은 [복제] 대신 편집에서 서식을 다시 올려 주세요'); return; }
        OverlayDoc.openItem(it);
        return;
      }
      if (mode === 'copy') {
        startEditor({ id: '', name: (it.name || '양식') + ' 사본', desc: it.desc || '', pages: pages.slice(0) });
        toast_('복제했습니다. 이름을 바꾸고 저장해 주세요');
        return;
      }
      startEditor({ id: it.id, name: it.name || '', desc: it.desc || '', pages: pages.slice(0) });
    }).catch(function () { toast_('네트워크 오류'); });
  }

  function delTemplate(id, name) {
    if (!confirm('양식 "' + (name || '') + '"을(를) 목록에서 삭제할까요?\n\n이미 만들어 보낸 문서는 그대로 남습니다.')) return;
    window.api({ action: 'deleteTemplate', sid: window.SID, id: id }).then(function (r) {
      if (r && r.ok) { toast_('삭제했습니다'); openList(); }
      else toast_('삭제하지 못했습니다');
    }).catch(function () { toast_('네트워크 오류'); });
  }

  function startNew() {
    startEditor({
      id: '', name: '', desc: '',
      pages: ['<h1>문서 제목</h1><p>내용을 입력하세요. 툴바에서 서식과 전자계약 항목을 넣을 수 있습니다.</p><p><br></p>']
    });
  }

  /* ── 편집 화면 ─────────────────────────────────────────── */
  function startEditor(t) {
    ST = { id: t.id || '', name: t.name || '', desc: t.desc || '', pages: (t.pages && t.pages.length ? t.pages : ['<p><br></p>']), dirty: false, sel: null, selType: '' };
    var b = body();
    b.innerHTML =
      '<div class="edwrap">' +
      '<div class="edtop">' +
      '<button class="btn gray sm" id="edBack">← 양식 목록</button>' +
      '<input class="edname" id="edName" maxlength="40" placeholder="양식 이름 (예: 근로계약서)">' +
      '<span class="muted small" id="edDirty"></span>' +
      '<button class="btn gray sm" id="edPrev">미리보기</button>' +
      '<button class="btn sm" id="edSave">저장</button>' +
      '</div>' +
      '<div class="edtools">' +
      '<div class="grp ocrgrp">' +
      '<button class="tb add" id="edOcr" title="사진·PDF를 글자로">📷 문서 가져오기</button>' +
      '<button class="tb" id="edOverlay" title="이미 만든 서식(PDF·사진) 위에 칸을 얹기">🖼 서식 위에 올리기</button>' +
      '</div>' +
      '<div class="grp">' +
      '<select id="edSize" title="글꼴 크기"><option value="">크기</option><option value="11">11</option><option value="13">13</option><option value="15" selected>15</option><option value="18">18</option><option value="21">21</option><option value="26">26</option><option value="32">32</option></select>' +
      '<button class="tb" data-cmd="bold" title="굵게"><b>B</b></button>' +
      '<button class="tb" data-cmd="italic" title="기울임"><i>I</i></button>' +
      '<button class="tb" data-cmd="underline" title="밑줄"><u>U</u></button>' +
      '<label class="tb color" title="글자색">A<input type="color" id="edFg" value="#111111"></label>' +
      '<label class="tb color" title="배경색(형광)">▮<input type="color" id="edBg" value="#fff3a3"></label>' +
      '</div>' +
      '<div class="grp">' +
      '<button class="tb" data-cmd="justifyLeft" title="왼쪽 정렬">⇤</button>' +
      '<button class="tb" data-cmd="justifyCenter" title="가운데 정렬">↔</button>' +
      '<button class="tb" data-cmd="justifyRight" title="오른쪽 정렬">⇥</button>' +
      '<select id="edLh" title="줄 간격"><option value="">줄간격</option><option value="1.2">1.2</option><option value="1.45">1.45</option><option value="1.7">1.7</option><option value="2">2.0</option><option value="2.4">2.4</option></select>' +
      '<button class="tb" data-cmd="insertUnorderedList" title="글머리 기호">• 목록</button>' +
      '<button class="tb" data-cmd="insertOrderedList" title="번호 목록">1. 목록</button>' +
      '<button class="tb" id="edHr" title="구분선">―</button>' +
      '<button class="tb" id="edTable" title="표 삽입">▦ 표</button>' +
      '<button class="tb" id="edImg" title="이미지(도장·로고)">🖼</button>' +
      '<button class="tb" data-cmd="undo" title="되돌리기">↶</button>' +
      '<button class="tb" data-cmd="redo" title="다시 실행">↷</button>' +
      '</div>' +
      '<div class="grp flds">' +
      '<select id="edVar">' + STD.map(function (v) { return '<option value="' + esc_(v) + '">{{' + esc_(v) + '}}</option>'; }).join('') +
      '<option value="__custom">직접 입력…</option></select>' +
      '<button class="tb add" id="edAuto">+ 자동입력</button>' +
      '<button class="tb add" id="edChk">+ 체크박스</button>' +
      '<button class="tb add" id="edIn">+ 글쓰기</button>' +
      '<button class="tb add" id="edSign">+ 서명란</button>' +
      '</div>' +
      '<div class="grp">' +
      '<button class="tb" id="edAddPage" title="페이지 추가">+ 페이지</button>' +
      '</div>' +
      '</div>' +
      '<div class="edcanvas"><div class="edpages" id="edPages"></div></div>' +
      '<div class="edinspect hidden" id="edInspect"></div>' +
      '<input type="file" accept="image/*" id="edFile" style="display:none">' +
      '<input type="file" accept="application/pdf,image/*,.pdf" id="edOvFile2" style="display:none">' +
      '</div>';
    document.getElementById('edName').value = ST.name || '';
    renderPages();
    bindToolbar();
    bindSelTracking();
  }

  function renderPages() {
    var box = document.getElementById('edPages');
    box.innerHTML = '';
    ST.pages.forEach(function (html, i) {
      var fr = document.createElement('div');
      fr.className = 'ed-frame';
      fr.innerHTML = '<div class="cw-page"><div class="cw-body" contenteditable="true" data-pi="' + i + '">' + html + '</div>' +
        '<div class="cw-brand">가온누리산후도우미</div><div class="cw-pnum">' + (i + 1) + ' / ' + ST.pages.length + '</div></div>';
      fr.querySelectorAll('.fm').forEach(function (n) { n.setAttribute('contenteditable', 'false'); });
      if (ST.pages.length > 1) {
        var del = document.createElement('button');
        del.className = 'ed-pgdel';
        del.textContent = '이 페이지 삭제';
        del.addEventListener('click', function (e) {
          e.stopPropagation();
          if (!confirm((i + 1) + '번 페이지를 삭제할까요?')) return;
          collect();
          ST.pages.splice(i, 1);
          renderPages();
          markDirty();
        });
        fr.appendChild(del);
      }
      box.appendChild(fr);
    });
    box.querySelectorAll('.cw-body').forEach(function (bd) {
      bd.addEventListener('input', markDirty);
      bd.addEventListener('click', onFieldClick);
      bd.addEventListener('keyup', onFieldClick);
    });
    layoutEditorPages();
  }

  function layoutEditorPages() {
    var box = document.getElementById('edPages');
    if (!box) return;
    var avail = Math.min((box.clientWidth || 900) - 8, 794);
    var k = Math.min(1, Math.max(0.42, avail / 794));
    box.querySelectorAll('.ed-frame').forEach(function (fr) {
      var pg = fr.querySelector('.cw-page');
      pg.style.transformOrigin = 'top left';
      pg.style.transform = 'scale(' + k + ')';
      fr.style.height = Math.round(1123 * k) + 'px';
      fr.style.width = Math.round(794 * k) + 'px';
    });
  }

  function markDirty() {
    ST.dirty = true;
    var d = document.getElementById('edDirty');
    if (d) d.textContent = '저장하지 않은 변경';
  }

  /* ── 선택 위치 기억 ────────────────────────────────────── */
  function bindSelTracking() {
    document.addEventListener('selectionchange', function () {
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      var n = sel.anchorNode;
      var bodyEl = n && (n.nodeType === 1 ? n : n.parentNode);
      while (bodyEl && bodyEl !== document.body) {
        if (bodyEl.classList && bodyEl.classList.contains('cw-body')) { lastRange = sel.getRangeAt(0).cloneRange(); return; }
        bodyEl = bodyEl.parentNode;
      }
    });
  }
  function restoreRange() {
    if (!lastRange) {
      var b0 = document.querySelector('.cw-body');
      if (b0) { lastRange = document.createRange(); lastRange.selectNodeContents(b0); lastRange.collapse(false); }
    }
    if (!lastRange) return false;
    var sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(lastRange);
    return true;
  }
  function currentBody() {
    var sel = window.getSelection();
    var n = sel && sel.anchorNode;
    var e = n && (n.nodeType === 1 ? n : n.parentNode);
    while (e && e !== document.body) {
      if (e.classList && e.classList.contains('cw-body')) return e;
      e = e.parentNode;
    }
    return document.querySelector('.cw-body');
  }

  /* ── 툴바 ─────────────────────────────────────────────── */
  function bindToolbar() {
    var b = body();
    b.querySelectorAll('[data-cmd]').forEach(function (btn) {
      btn.addEventListener('mousedown', function (e) { e.preventDefault(); });
      btn.addEventListener('click', function () {
        var cmd = btn.getAttribute('data-cmd');
        restoreRange();
        try { document.execCommand('styleWithCSS', false, true); } catch (e) { }
        try { document.execCommand(cmd, false, null); } catch (e) { }
        markDirty();
      });
    });
    b.querySelector('#edSize').addEventListener('change', function () {
      var v = this.value; if (!v) return;
      restoreRange();
      inlineStyle({ fontSize: v + 'px' });
      this.value = '';
    });
    b.querySelector('#edFg').addEventListener('input', function () { restoreRange(); inlineStyle({ color: this.value }); });
    b.querySelector('#edBg').addEventListener('input', function () { restoreRange(); inlineStyle({ backgroundColor: this.value }); });
    b.querySelector('#edLh').addEventListener('change', function () {
      var v = this.value; if (!v) return;
      restoreRange();
      blockStyle({ lineHeight: v });
      this.value = '';
    });
    b.querySelector('#edOcr').addEventListener('click', function () { if (window.EsignOcr) EsignOcr.open(); });
    b.querySelector('#edOverlay').addEventListener('click', function () {
      if (!(ST.dirty && !confirm('저장하지 않은 변경이 있습니다. 서식 위에 만들기로 바꿀까요?'))) {
        document.getElementById('edOvFile2').click();
      }
    });
    var ovf = document.getElementById('edOvFile2');
    if (ovf) ovf.addEventListener('change', function (e) {
      var f = Array.prototype.slice.call(e.target.files || [])[0];
      e.target.value = '';
      if (!f) return;
      if (window.OverlayDoc) OverlayDoc.openNew(f, { name: ST.name || '' });
    });
    b.querySelector('#edHr').addEventListener('click', function () { insertHTML('<hr>'); });
    b.querySelector('#edTable').addEventListener('click', insertTable);
    b.querySelector('#edImg').addEventListener('click', function () { document.getElementById('edFile').click(); });
    b.querySelector('#edFile').addEventListener('change', onFile);
    b.querySelector('#edAuto').addEventListener('click', function () { insertAuto(); });
    b.querySelector('#edChk').addEventListener('click', function () { insertField('chk'); });
    b.querySelector('#edIn').addEventListener('click', function () { insertField('in'); });
    b.querySelector('#edSign').addEventListener('click', function () { insertField('sign'); });
    b.querySelector('#edAddPage').addEventListener('click', addPage);
    b.querySelector('#edSave').addEventListener('click', save);
    b.querySelector('#edPrev').addEventListener('click', preview);
    b.querySelector('#edBack').addEventListener('click', function () {
      if (ST.dirty && !confirm('저장하지 않은 변경이 있습니다. 목록으로 돌아갈까요?')) return;
      openList();
    });
    b.querySelector('#edName').addEventListener('input', function () { ST.name = this.value; markDirty(); });
    window.addEventListener('resize', function () { layoutEditorPages(); });
  }

  function inlineStyle(styles) {
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    var r = sel.getRangeAt(0);
    if (r.collapsed) { toast_('꾸밀 글자를 먼저 선택해 주세요'); return; }
    var span = document.createElement('span');
    Object.keys(styles).forEach(function (k) { span.style[k] = styles[k]; });
    try { r.surroundContents(span); }
    catch (e) { var frag = r.extractContents(); span.appendChild(frag); r.insertNode(span); }
    var nr = document.createRange(); nr.selectNodeContents(span); nr.collapse(false);
    sel.removeAllRanges(); sel.addRange(nr);
    lastRange = nr.cloneRange();
    markDirty();
  }
  function blockStyle(styles) {
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    var node = sel.getRangeAt(0).startContainer;
    if (node.nodeType !== 1) node = node.parentNode;
    while (node && node !== document.body) {
      if (/^(P|DIV|LI|H1|H2|H3|TD|TH)$/.test(node.tagName)) break;
      node = node.parentNode;
    }
    if (!node || node === document.body) node = currentBody();
    if (node && node.style) {
      Object.keys(styles).forEach(function (k) { node.style[k] = styles[k]; });
      markDirty();
    }
  }

  function insertHTML(html) {
    if (!restoreRange()) { toast_('문서를 먼저 눌러 주세요'); return; }
    var bd = currentBody();
    if (bd && bd.focus) { try { bd.focus(); } catch (e) { } }
    try { document.execCommand('insertHTML', false, html); } catch (e) { }
    markDirty();
  }

  function insertAuto() {
    var sel = document.getElementById('edVar');
    var v = sel.value;
    if (v === '__custom') {
      v = (prompt('자동입력 이름 (예: 관리사명, 계좌번호)', '') || '').trim();
      if (!v) return;
      v = v.replace(/[{}]/g, '').slice(0, 20);
      if (!/^[가-힣a-zA-Z0-9 _-]{1,20}$/.test(v)) { toast_('이름은 한글·영문·숫자로 20자 이내로 적어 주세요'); return; }
      if (!sel.querySelector('option[value="' + v + '"]')) {
        var o = document.createElement('option'); o.value = v; o.textContent = '{{' + v + '}}';
        sel.insertBefore(o, sel.lastElementChild);
      }
    }
    insertHTML('<span class="fm fm-auto" data-var="' + esc_(v) + '" contenteditable="false">{{' + esc_(v) + '}}</span>&nbsp;');
  }

  function insertField(kind) {
    var id = fid_();
    if (kind === 'chk') {
      insertHTML('<span class="fm fm-chk" data-fid="' + id + '" data-label="동의합니다" data-req="1" data-def="0" contenteditable="false"><span class="bx"></span><span class="lb">동의합니다</span></span>&nbsp;');
    } else if (kind === 'in') {
      insertHTML('<span class="fm fm-in" data-fid="' + id + '" data-ph="입력" data-lines="1" data-w="150" data-req="1" contenteditable="false"></span>&nbsp;');
    } else {
      insertHTML('<span class="fm fm-sign" data-fid="' + id + '" data-label="서명" data-w="180" data-h="72" data-req="1" data-all="1" contenteditable="false"><span class="sg-lb">서명</span></span>&nbsp;');
    }
    setTimeout(function () {
      var n = document.querySelector('.cw-body [data-fid="' + id + '"]');
      if (n) selectField(n);
    }, 30);
  }

  function insertTable() {
    var r = parseInt(prompt('표 행 수 (1~15)', '3'), 10);
    if (!r || r < 1) return;
    var c = parseInt(prompt('표 열 수 (1~8)', '2'), 10);
    if (!c || c < 1) return;
    r = Math.min(15, r); c = Math.min(8, c);
    var h = '<table><tbody>';
    for (var i = 0; i < r; i++) {
      h += '<tr>';
      for (var j = 0; j < c; j++) h += '<td><br></td>';
      h += '</tr>';
    }
    h += '</tbody></table><p><br></p>';
    insertHTML(h);
  }

  function onFile(e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type)) { toast_('이미지 파일을 골라 주세요'); return; }
    var rd = new FileReader();
    rd.onload = function () {
      var img = new Image();
      img.onload = function () {
        var maxW = 600, maxH = 420;
        var w = img.width, h = img.height;
        var k = Math.min(1, maxW / w, maxH / h);
        w = Math.round(w * k); h = Math.round(h * k);
        var cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        var cx = cv.getContext('2d');
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h);
        cx.drawImage(img, 0, 0, w, h);
        var out = cv.toDataURL('image/jpeg', 0.85);
        if (out.length > 60000) out = cv.toDataURL('image/jpeg', 0.65);
        if (out.length > 90000) { toast_('이미지가 너무 큽니다. 더 작은 사진으로 넣어 주세요'); return; }
        insertHTML('<img src="' + out + '" alt="" style="width:' + Math.min(w, 360) + 'px;height:auto"> ');
      };
      img.src = rd.result;
    };
    rd.readAsDataURL(f);
  }

  function addPage() {
    collect();
    ST.pages.push('<p><br></p>');
    renderPages();
    markDirty();
    setTimeout(function () {
      var all = document.querySelectorAll('.cw-body');
      var last = all[all.length - 1];
      if (last) { last.scrollIntoView({ behavior: 'smooth', block: 'center' }); last.focus(); }
    }, 60);
  }

  /* ── 필드 선택·설정 ────────────────────────────────────── */
  function onFieldClick(e) {
    var n = e.target.closest ? e.target.closest('.fm') : null;
    if (!n) { clearSel(); return; }
    e.preventDefault();
    if (n.classList.contains('fm-auto')) { selectField(n); return; }
    selectField(n);
  }
  function clearSel() {
    document.querySelectorAll('.fm.sel').forEach(function (x) { x.classList.remove('sel'); });
    ST.sel = null;
    var i = document.getElementById('edInspect');
    if (i) { i.classList.add('hidden'); i.innerHTML = ''; }
  }
  function selectField(n) {
    clearSel();
    n.classList.add('sel');
    ST.sel = n;
    inspector(n);
  }
  function attr(n, k, d) { var v = n.getAttribute(k); return v == null ? d : v; }

  function inspector(n) {
    var box = document.getElementById('edInspect');
    if (!box) return;
    box.classList.remove('hidden');
    var type = n.classList.contains('fm-auto') ? 'auto' : n.classList.contains('fm-chk') ? 'chk' : n.classList.contains('fm-in') ? 'in' : 'sign';
    var h = '<div class="inshead">' + (type === 'auto' ? '자동입력' : type === 'chk' ? '체크박스' : type === 'in' ? '글쓰기' : '서명란') + '</div>';
    if (type === 'auto') {
      h += '<div class="insrow"><label>변수</label><input id="insVar" value="' + esc_(attr(n, 'data-var', '')) + '" maxlength="20"></div>';
    } else {
      h += '<div class="insrow"><label>' + (type === 'in' ? '안내문구' : '라벨') + '</label><input id="insLabel" value="' +
        esc_(attr(n, type === 'in' ? 'data-ph' : 'data-label', '')) + '" maxlength="30"></div>';
      h += '<div class="insrow"><label>너비</label><input id="insW" type="number" min="40" max="680" step="10" value="' + attr(n, 'data-w', '150') + '"><span class="muted small">px</span></div>';
      if (type === 'sign') h += '<div class="insrow"><label>높이</label><input id="insH" type="number" min="36" max="260" step="6" value="' + attr(n, 'data-h', '72') + '"><span class="muted small">px</span></div>';
      if (type === 'in') h += '<div class="insrow"><label>줄 수</label><input id="insLines" type="number" min="1" max="8" value="' + attr(n, 'data-lines', '1') + '"><span class="muted small">2줄 이상은 여러 줄 입력</span></div>';
      h += '<div class="insrow"><label>필수</label><input id="insReq" type="checkbox"' + (attr(n, 'data-req', '0') === '1' ? ' checked' : '') + '></div>';
      if (type === 'chk') h += '<div class="insrow"><label>기본 체크</label><input id="insDef" type="checkbox"' + (attr(n, 'data-def', '0') === '1' ? ' checked' : '') + '></div>';
      if (type === 'sign') h += '<div class="insrow"><label>일괄 서명</label><input id="insAll" type="checkbox"' + (attr(n, 'data-all', '1') !== '0' ? ' checked' : '') + '><span class="muted small">한 번 서명으로 모든 서명란에 적용</span></div>';
    }
    h += '<div class="insbtns"><button class="btn del sm" id="insDel">이 필드 삭제</button><button class="btn gray sm" id="insClose">닫기</button></div>';
    box.innerHTML = h;
    function set(k, v) { n.setAttribute(k, v); ST.dirty = true; }
    function repaint() {
      if (type === 'chk') n.innerHTML = '<span class="bx"></span><span class="lb">' + esc_(attr(n, 'data-label', '')) + '</span>';
      if (type === 'sign') n.innerHTML = '<span class="sg-lb">' + esc_(attr(n, 'data-label', '서명')) + '</span>';
    }
    if (type === 'auto') {
      box.querySelector('#insVar').addEventListener('input', function () {
        var v = this.value.replace(/[{}]/g, '').slice(0, 20);
        set('data-var', v); n.textContent = '{{' + v + '}}';
      });
    } else {
      box.querySelector('#insLabel').addEventListener('input', function () { set(type === 'in' ? 'data-ph' : 'data-label', this.value); repaint(); });
      box.querySelector('#insW').addEventListener('input', function () { set('data-w', String(Math.max(40, Math.min(680, Number(this.value) || 150)))); });
      if (type === 'sign') box.querySelector('#insH').addEventListener('input', function () { set('data-h', String(Math.max(36, Math.min(260, Number(this.value) || 72)))); });
      if (type === 'in') box.querySelector('#insLines').addEventListener('input', function () { set('data-lines', String(Math.max(1, Math.min(8, Number(this.value) || 1)))); });
      box.querySelector('#insReq').addEventListener('change', function () { set('data-req', this.checked ? '1' : '0'); });
      if (type === 'chk') box.querySelector('#insDef').addEventListener('change', function () { set('data-def', this.checked ? '1' : '0'); });
      if (type === 'sign') box.querySelector('#insAll').addEventListener('change', function () { set('data-all', this.checked ? '1' : '0'); });
    }
    box.querySelector('#insDel').addEventListener('click', function () {
      n.remove(); clearSel(); ST.dirty = true;
    });
    box.querySelector('#insClose').addEventListener('click', clearSel);
  }

  /* ── 저장·미리보기 ─────────────────────────────────────── */
  function collect() {
    var list = [];
    document.querySelectorAll('.cw-body').forEach(function (bd) { list.push(bd.innerHTML); });
    if (list.length) ST.pages = list;
  }
  function save() {
    collect();
    var name = (document.getElementById('edName').value || '').trim();
    if (!name) { toast_('양식 이름을 적어 주세요'); document.getElementById('edName').focus(); return; }
    var doc = { v: 1, pages: ST.pages.map(function (h) { return CustomDoc.sanitize(h); }) };
    if (JSON.stringify(doc).length > 110000) { toast_('문서가 너무 큽니다. 이미지를 줄이거나 페이지를 나눠 주세요'); return; }
    var btn = document.getElementById('edSave');
    btn.disabled = true; btn.textContent = '저장 중…';
    window.api({ action: 'saveTemplate', sid: window.SID, id: ST.id || '', name: name, desc: ST.desc || '', doc: doc }).then(function (r) {
      btn.disabled = false; btn.textContent = '저장';
      if (!r || !r.ok) { toast_('저장하지 못했습니다' + (r && r.error ? ' (' + r.error + ')' : '')); return; }
      ST.id = r.id; ST.name = name; ST.dirty = false;
      document.getElementById('edDirty').textContent = '저장됨';
      toast_('양식을 저장했습니다');
    }).catch(function () { btn.disabled = false; btn.textContent = '저장'; toast_('네트워크 오류'); });
  }

  function preview() {
    collect();
    var doc = { pages: ST.pages.map(function (h) { return CustomDoc.sanitize(h); }) };
    var host = document.createElement('div');
    host.className = 'sheet pvsheet';
    host.innerHTML = '<div class="panel pvpanel"><div class="pvhead"><div style="flex:1"><div class="pvtitle">미리보기</div>' +
      '<div class="muted small">' + esc_(document.getElementById('edName').value || '양식') + ' · 수신자 화면</div></div>' +
      '<button class="btn gray pvclose" id="edPvClose">닫기</button></div><div class="pvbody" id="edPvBody"></div></div>';
    document.body.appendChild(host);
    var box = host.querySelector('#edPvBody');
    var sample = {
      name: '홍길동', phone: '010-0000-0000', address: '대전광역시 유성구 대학로 99', birth: '1990-01-01',
      start: '2026-12-01', end: '2026-12-20', prefill: { 금액: '1,000,000' }
    };
    CustomDoc.renderInto(box, doc, { ct: sample, ro: true });
    host.querySelector('#edPvClose').addEventListener('click', function () { host.remove(); });
    setTimeout(function () { CustomDoc.layout(); }, 80);
  }

  /* ── 문서 가져오기(사진·PDF OCR) 결과 넣기 ──────────────── */
  function ocrInsertPages(pages) {
    if (!pages || !pages.length) return false;
    collect();
    var hasText = false;
    document.querySelectorAll('.cw-body').forEach(function (bd) {
      if (String(bd.textContent || '').replace(/\s+/g, '').length) hasText = true;
    });
    if (hasText && !confirm('지금 쓰던 내용을 지우고 읽은 문서 ' + pages.length + '쪽으로 채울까요?')) return false;
    ST.pages = pages.map(function (h) { return CustomDoc.sanitize(h); });
    renderPages();
    markDirty();
    setTimeout(function () {
      layoutEditorPages();
      var first = document.querySelector('.cw-body');
      if (first && first.scrollIntoView) first.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return true;
  }
  function ocrInsertHtml(html) {
    if (!document.querySelector('.cw-body')) return false;
    insertHTML(CustomDoc.sanitize(html) + '<p><br></p>');
    return true;
  }

  return { openList: openList, ocrInsertPages: ocrInsertPages, ocrInsertHtml: ocrInsertHtml };
})();
