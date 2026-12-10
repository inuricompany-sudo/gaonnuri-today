/* =============================================================
   가온누리 전자계약 — PDF·이미지 서식 위 오버레이 양식
   · 서식(PDF 여러 쪽 / 이미지)을 A4 비율 배경으로 깔고
     자동입력·체크박스·글쓰기·서명란을 그 위에 배치합니다.
   · 스냅(네모 칸·표 칸·밑줄·정렬선)은 100% 브라우저 안에서만 계산합니다.
     (Canvas getImageData 픽셀/선분 분석 — 외부 API 호출 없음)
   · 제미나이는 [✨ AI 자리 추천 비교] 를 눌렀을 때만 부르는 보조 엔진입니다.
     AI 를 부르지 않아도 편집·스냅·수신자 서명·PDF 생성이 모두 동작합니다.
   · 임계값은 snap_rules.json 에서 조정합니다(코드 수정 없이 튜닝 가능).
   ============================================================= */
var OverlayDoc = (function () {
  var A4W = 595.28, A4H = 841.89;      // A4 pt
  var PAGE_PX = 794, K = PAGE_PX / A4W; // 96dpi 화면 px / pt
  var FONT = '"Noto Sans KR","Malgun Gothic","Apple SD Gothic Neo","NanumGothic",sans-serif';
  var RULES_URL = 'snap_rules.json?v=1';
  var STD_VARS = ['이름', '연락처', '주소', '생년월일', '시작일', '종료일', '기간', '금액', '작성일'];

  var DEF_RULES = {
    version: 0,
    analysis: { scalePxPerPt: 2.0, darkThreshold: 150, minRunPx: 2, maxPixels: 9000000 },
    lines: { minLengthPt: 18, maxThicknessPt: 3.5, mergeOverlapRatio: 0.6 },
    checkbox: { minPt: 5, maxPt: 26, aspectMin: 0.62, aspectMax: 1.6, interiorDarkRatio: 0.18, sideCoverage: 0.55, isolationPx: 3, isolationDarkRatio: 0.2, xTolerancePt: 2.5, labelGapPt: 90 },
    cell: { minWidthPt: 16, minHeightPt: 9, maxHeightPt: 360, paddingPt: 2, xTolerancePt: 4 },
    underline: { minLengthPt: 26, maxThicknessPt: 3.5 },
    snap: { checkboxCenterPt: 22, cellCenterPt: 30, cellInsideSlackPt: 14, edgePt: 5, guidePt: 7, lineBottomUpPt: 14, lineBottomDownPt: 40, minFieldPt: 6 },
    defaults: { checkSizePt: 9, textWidthPt: 120, textHeightPt: 18, signWidthPt: 130, signHeightPt: 45, fontSizePt: 10 }
  };

  var R = null, _rulesJob = null;
  var _srcCache = {};        // fileId | tok:토큰 → source
  var _jpegCache = {};       // key|page|width → dataURL
  var ST = null;             // 편집기 상태
  var _aiBusy = false;

  /* ── 공통 도우미 ─────────────────────────────────────────── */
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
  function toast_(m) { if (window.toast) window.toast(m); else try { console.log(m); } catch (e) { } }
  function uid_() { return 'o' + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 5); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function merge2(a, b) {
    var o = {};
    Object.keys(a || {}).forEach(function (k) { o[k] = a[k]; });
    Object.keys(b || {}).forEach(function (k) {
      if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) o[k] = merge2(a[k], b[k]);
      else o[k] = b[k];
    });
    return o;
  }
  function rules() { return R || DEF_RULES; }
  function loadRules() {
    if (_rulesJob) return _rulesJob;
    _rulesJob = fetch(RULES_URL, { cache: 'no-store' }).then(function (r) { return r.json(); })
      .then(function (j) { R = merge2(DEF_RULES, j || {}); return R; })
      .catch(function () { R = DEF_RULES; return R; });
    return _rulesJob;
  }
  function b64ToBytes(b64) {
    var bin = atob(String(b64 || '')), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a;
  }
  function bytesToB64(bytes) {
    var s = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(s);
  }
  function isOverlay(doc) { return !!(doc && doc.mode === 'overlay' && doc.fields && doc.pages); }

  /* ── 템플릿 → app.js 필드 형식 ───────────────────────────── */
  function fields(doc) {
    var out = [];
    ((doc && doc.fields) || []).forEach(function (f) {
      out.push({
        id: f.id, t: f.t, p: f.p, x: f.x, y: f.y, w: f.w, h: f.h,
        req: !!f.req, label: f.label || '', varName: f.var || '',
        lines: f.lines || 1, all: f.all !== false, size: f.size || 10,
        ph: f.ph || '', def: f.def ? 1 : 0, src: f.src || ''
      });
    });
    return out;
  }
  function autoVars(doc) {
    var out = [];
    ((doc && doc.fields) || []).forEach(function (f) {
      if (f.t === 'auto' && f.var && out.indexOf(f.var) < 0) out.push(f.var);
    });
    return out;
  }
  function pagesOf(doc) {
    var n = (doc && doc.pages && doc.pages.length) || 0;
    if ((doc && doc.bg && doc.bg.pages) > n) n = doc.bg.pages;
    var out = [];
    for (var i = 0; i < n; i++) out.push(i + 1);
    return out;
  }

  /* ── 배경 서식 불러오기 ──────────────────────────────────── */
  function apiBg(ref) {
    var p = { action: 'bg' };
    if (ref && ref.fileId) { p.sid = window.SID; p.fileId = ref.fileId; }
    else if (ref && ref.token) p.token = ref.token;
    else p.token = (window.CT || {}).token;
    return window.api(p);
  }
  function openSource(bytes, mime, name) {
    if (/pdf/i.test(mime) || /\.pdf$/i.test(name || '')) {
      return pdfjsLib.getDocument({
        data: bytes.slice(0),
        cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/', cMapPacked: true
      }).promise.then(function (pdf) {
        return { kind: 'pdf', mime: 'application/pdf', name: name || 'form.pdf', bytes: bytes, pdf: pdf, pageCount: pdf.numPages };
      });
    }
    return new Promise(function (res, rej) {
      var blob = new Blob([bytes], { type: mime || 'image/png' });
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        res({ kind: 'img', mime: mime || 'image/png', name: name || 'form.png', bytes: bytes, img: img, pageCount: 1, url: url });
      };
      img.onerror = function () { rej(new Error('img_load')); };
      img.src = url;
    });
  }
  function loadRef(ref) {
    var key = (ref && ref.fileId) ? ('f:' + ref.fileId) : ('t:' + ((ref && ref.token) || (window.CT || {}).token));
    if (_srcCache[key]) return Promise.resolve(_srcCache[key]);
    return apiBg(ref).then(function (r) {
      if (!r || !r.ok) { var e = new Error((r && r.error) || 'bg_fail'); e.code = (r && r.error) || 'bg_fail'; throw e; }
      return openSource(b64ToBytes(r.b64), r.mime || 'application/pdf', r.name || '');
    }).then(function (src) { _srcCache[key] = src; return src; });
  }
  function sourceKey(src) { return src ? (src.kind + ':' + (src.name || '') + ':' + src.pageCount) : ''; }
  function edKey() {
    if (!ST) return 'ed';
    return 'ed:' + (ST.id || 'new') + ':' + ((ST.newFile && ST.newFile.name) || (ST.bg && ST.bg.fileId) || '') + ':' + (ST.newFile ? ST.newFile.b64.length : 0);
  }

  /* 한 쪽을 A4 비율(794×1123 비율 = 595.28×841.89) 캔버스에 꼭 맞춰 그립니다 */
  function renderPageToCanvas(src, pno, targetW) {
    var cw = Math.round(targetW), ch = Math.round(targetW * A4H / A4W);
    var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    var cx = cv.getContext('2d');
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, cw, ch);
    if (src.kind === 'img') {
      var iw = src.img.naturalWidth || src.img.width, ih = src.img.naturalHeight || src.img.height;
      var ki = Math.min(cw / iw, ch / ih);
      cx.drawImage(src.img, (cw - iw * ki) / 2, (ch - ih * ki) / 2, iw * ki, ih * ki);
      return Promise.resolve(cv);
    }
    return src.pdf.getPage(pno).then(function (page) {
      var vp0 = page.getViewport({ scale: 1 });
      var s = Math.min(cw / vp0.width, ch / vp0.height);
      var vp = page.getViewport({ scale: s });
      var pc = document.createElement('canvas');
      pc.width = Math.max(1, Math.round(vp.width)); pc.height = Math.max(1, Math.round(vp.height));
      var px = pc.getContext('2d');
      px.fillStyle = '#fff'; px.fillRect(0, 0, pc.width, pc.height);
      return page.render({ canvasContext: px, viewport: vp }).promise.then(function () {
        cx.drawImage(pc, (cw - pc.width) / 2, (ch - pc.height) / 2);
        pc.width = 0; pc.height = 0;
        return cv;
      });
    });
  }
  function pageJpeg(src, pno, targetW, key) {
    var ck = key + '|' + pno + '|' + targetW;
    if (_jpegCache[ck]) return Promise.resolve(_jpegCache[ck]);
    return renderPageToCanvas(src, pno, targetW).then(function (cv) {
      var url = cv.toDataURL('image/jpeg', 0.9);
      _jpegCache[ck] = url;
      cv.width = 0; cv.height = 0;
      return url;
    });
  }
  /* 한 번만 그려서 화면 그림 + 스냅 분석을 함께 만듭니다(편집기용) */
  function pageInfo(src, pno, targetW, key) {
    var ck = key + '|' + pno + '|' + targetW;
    var r = rules();
    return renderPageToCanvas(src, pno, targetW).then(function (cv) {
      var url = _jpegCache[ck] || cv.toDataURL('image/jpeg', 0.9);
      _jpegCache[ck] = url;
      var an = document.createElement('canvas');
      an.width = Math.max(200, Math.round(A4W * r.analysis.scalePxPerPt));
      an.height = Math.max(280, Math.round(A4H * r.analysis.scalePxPerPt));
      var ax = an.getContext('2d');
      ax.fillStyle = '#fff'; ax.fillRect(0, 0, an.width, an.height);
      ax.drawImage(cv, 0, 0, an.width, an.height);
      var img = ax.getImageData(0, 0, an.width, an.height).data;
      var t = Snap.analyze(img, an.width, an.height, an.width / A4W, an.height / A4H, r);
      an.width = 0; an.height = 0;
      cv.width = 0; cv.height = 0;
      return { url: url, targets: t };
    });
  }

  /* =============================================================
     로컬 스냅 엔진 (순수 Canvas 픽셀·선분 분석)
     ============================================================= */
  var Snap = (function () {
    function overlap(a0, a1, b0, b1) { return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0) + 1); }

    function mergeLines(bin, w, h, horizontal, r, sx, sy) {
      var minRun = Math.max(1, Math.round(r.analysis.minRunPx));
      var ovr = r.lines.mergeOverlapRatio || 0.6;
      var done = [], active = [];
      var outer = horizontal ? h : w, inner = horizontal ? w : h;
      for (var o = 0; o < outer; o++) {
        for (var k = active.length - 1; k >= 0; k--) {
          if (active[k].y1 < o - 1) { done.push(active[k]); active.splice(k, 1); }
        }
        var p = 0;
        while (p < inner) {
          var isDark = horizontal ? bin[o * w + p] : bin[p * w + o];
          if (!isDark) { p++; continue; }
          var p0 = p;
          while (p < inner && (horizontal ? bin[o * w + p] : bin[p * w + o])) p++;
          if (p - p0 < minRun) continue;
          var hit = null;
          for (var i = 0; i < active.length; i++) {
            var a = active[i];
            if (a.y1 === o - 1 && overlap(a.x0, a.x1, p0, p - 1) >= ovr * Math.max(a.x1 - a.x0 + 1, p - p0)) { hit = a; break; }
          }
          if (hit) { hit.x0 = Math.min(hit.x0, p0); hit.x1 = Math.max(hit.x1, p - 1); hit.y1 = o; }
          else active.push({ x0: p0, x1: p - 1, y0: o, y1: o });
        }
      }
      done = done.concat(active);
      var maxThick = r.lines.maxThicknessPt * (horizontal ? sy : sx);
      var minLen = Math.min(r.checkbox.minPt, r.underline.minLengthPt, r.lines.minLengthPt) * (horizontal ? sx : sy);
      var out = [];
      done.forEach(function (a) {
        if (a.y1 - a.y0 + 1 > maxThick) return;
        if (a.x1 - a.x0 + 1 < minLen) return;
        if (horizontal) {
          out.push({ x0: a.x1 !== undefined ? a.x0 / sx : 0, x1: (a.x1 + 1) / sx, y: (a.y0 + a.y1 + 1) / 2 / sy, t: (a.y1 - a.y0 + 1) / sy });
        } else {
          out.push({ y0: a.x0 !== undefined ? a.x0 / sy : 0, y1: (a.x1 + 1) / sy, x: (a.y0 + a.y1 + 1) / 2 / sx, t: (a.y1 - a.y0 + 1) / sx });
        }
      });
      return out;
    }

    function analyze(data, w, h, sx, sy, r) {
      var thr = r.analysis.darkThreshold;
      var bin = new Uint8Array(w * h);
      for (var i = 0, j = 0; i < bin.length; i++, j += 4) {
        var g = (data[j] * 299 + data[j + 1] * 587 + data[j + 2] * 114) / 1000;
        bin[i] = g < thr ? 1 : 0;
      }
      return analyzeBin(bin, w, h, sx, sy, r);
    }

    function analyzeBin(bin, w, h, sx, sy, r) {
      var hlAll = mergeLines(bin, w, h, true, r, sx, sy);
      var vlAll = mergeLines(bin, w, h, false, r, sx, sy);
      var hl = hlAll.filter(function (l) { return l.x1 - l.x0 >= r.lines.minLengthPt; });
      var vl = vlAll.filter(function (l) { return l.y1 - l.y0 >= r.lines.minLengthPt; });
      var boxes = findBoxes(bin, w, h, hlAll, vlAll, r, sx, sy);
      var cells = findCells(hl, vl, r);
      var unders = [];
      hl.forEach(function (l) {
        if (l.x1 - l.x0 >= r.underline.minLengthPt && l.t <= r.underline.maxThicknessPt) unders.push(l);
      });
      return { boxes: boxes, cells: cells, hlines: hl, vlines: vl, underlines: unders };
    }

    function colDark(bin, w, h, x, y0, y1) {
      var c = Math.max(0, Math.min(w - 1, Math.round(x)));
      var n = 0, tot = 0;
      for (var y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) {
        tot++;
        if (bin[y * w + c] || bin[y * w + Math.max(0, c - 1)] || bin[y * w + Math.min(w - 1, c + 1)]) n++;
      }
      return tot ? n / tot : 0;
    }
    function inwardDark(bin, w, h, x0p, x1p, y0p, y1p, ratio) {
      var ix = Math.max(1, Math.round((x1p - x0p) * ratio)), iy = Math.max(1, Math.round((y1p - y0p) * ratio));
      var a = Math.min(x0p + ix, x1p), b = Math.max(x1p - ix, x0p);
      var c = Math.min(y0p + iy, y1p), d = Math.max(y1p - iy, y0p);
      var dark = 0, tot = 0;
      for (var y = Math.max(0, c); y <= Math.min(h - 1, d); y++) {
        for (var x = Math.max(0, a); x <= Math.min(w - 1, b); x++) { tot++; if (bin[y * w + x]) dark++; }
      }
      return tot ? dark / tot : 0;
    }
    function stripDark(bin, w, h, x0p, x1p, y0p, y1p) {
      var dark = 0, tot = 0;
      for (var y = Math.max(0, y0p); y <= Math.min(h - 1, y1p); y++) {
        for (var x = Math.max(0, x0p); x <= Math.min(w - 1, x1p); x++) { tot++; if (bin[y * w + x]) dark++; }
      }
      return tot ? dark / tot : 1;
    }

    function findBoxes(bin, w, h, hl, vl, r, sx, sy) {
      var cb = r.checkbox, out = [];
      var minL = cb.minPt, maxL = cb.maxPt, tol = cb.xTolerancePt;
      var sorted = hl.slice(0).sort(function (a, b) { return a.y - b.y; });
      for (var i = 0; i < sorted.length; i++) {
        var a = sorted[i];
        var la = a.x1 - a.x0;
        if (la < minL || la > maxL) continue;
        for (var j = i + 1; j < sorted.length; j++) {
          var b = sorted[j];
          var hgap = b.y - a.y;
          if (hgap < minL) continue;
          if (hgap > maxL) break;
          var lb = b.x1 - b.x0;
          if (lb < minL || lb > maxL) continue;
          if (Math.abs(a.x0 - b.x0) > tol || Math.abs(a.x1 - b.x1) > tol) continue;
          var aspect = la / hgap;
          if (aspect < cb.aspectMin || aspect > cb.aspectMax) continue;
          var x0p = Math.round(a.x0 * sx), x1p = Math.round(b.x1 * sx);
          var y0p = Math.round(a.y * sy), y1p = Math.round(b.y * sy);
          if (x1p - x0p < 2 || y1p - y0p < 2) continue;
          var covL = colDark(bin, w, h, x0p, y0p, y1p), covR = colDark(bin, w, h, x1p, y0p, y1p);
          if (covL < cb.sideCoverage || covR < cb.sideCoverage) continue;
          if (inwardDark(bin, w, h, x0p, x1p, y0p, y1p, 0.18) > cb.interiorDarkRatio) continue;
          var iso = Math.max(1, Math.round((cb.isolationPx || 3)));
          if (x0p - iso > 0 && stripDark(bin, w, h, x0p - iso, x0p - 1, y0p, y1p) > cb.isolationDarkRatio) continue;
          if (x1p + iso < w && stripDark(bin, w, h, x1p + 1, x1p + iso, y0p, y1p) > cb.isolationDarkRatio) continue;
          out.push({ type: 'check', x: a.x0, y: a.y, w: b.x1 - a.x0, h: hgap, cx: (a.x0 + b.x1) / 2, cy: (a.y + b.y) / 2 });
        }
      }
      /* 겹치는 중복 후보 제거(큰 것 우선) */
      out.sort(function (p, q2) { return (q2.w * q2.h) - (p.w * p.h); });
      var keep = [];
      out.forEach(function (b) {
        for (var k = 0; k < keep.length; k++) {
          var o = keep[k];
          if (b.x >= o.x - 1 && b.y >= o.y - 1 && b.x + b.w <= o.x + o.w + 1 && b.y + b.h <= o.y + o.h + 1) return;
        }
        keep.push(b);
      });
      return keep;
    }

    function findCells(hl, vl, r) {
      var c = r.cell, out = [], seen = {};
      var sorted = hl.slice(0).sort(function (a, b) { return a.y - b.y; });
      for (var i = 0; i < sorted.length; i++) {
        var top = sorted[i];
        for (var j = i + 1; j < sorted.length; j++) {
          var bot = sorted[j];
          var hh = bot.y - top.y;
          if (hh < c.minHeightPt) continue;
          if (hh > c.maxHeightPt) break;
          if (Math.abs(top.x0 - bot.x0) > c.xTolerancePt || Math.abs(top.x1 - bot.x1) > c.xTolerancePt) continue;
          var xs = [];
          for (var k = 0; k < vl.length; k++) {
            var v = vl[k];
            if (v.x < top.x0 - 1 || v.x > top.x1 + 1) continue;
            if (v.y0 <= top.y + 1 && v.y1 >= bot.y - 1) xs.push(v.x);
          }
          xs.sort(function (a, b) { return a - b; });
          for (var m = 0; m + 1 < xs.length; m++) {
            var wd = xs[m + 1] - xs[m];
            if (wd < c.minWidthPt) continue;
            var key = Math.round(xs[m] * 2) + ':' + Math.round(top.y * 2) + ':' + Math.round(wd * 2) + ':' + Math.round(hh * 2);
            if (seen[key]) continue;
            seen[key] = 1;
            out.push({ type: 'cell', x: xs[m], y: top.y, w: wd, h: hh, cx: xs[m] + wd / 2, cy: top.y + hh / 2 });
          }
        }
      }
      return out;
    }

    function dist(x1, y1, x2, y2) { return Math.sqrt((x1 - x2) * (x1 - x2) + (y1 - y2) * (y1 - y2)); }

    function move(tg, rect, kind, others, r, allow) {
      var out = { x: rect.x, y: rect.y, w: rect.w, h: rect.h, guides: [], hit: null };
      if (!allow || !tg) return out;
      var s = r.snap;
      var cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;

      if (kind === 'check') {
        var best = null, bd = 1e9;
        (tg.boxes || []).forEach(function (b) { var d = dist(cx, cy, b.cx, b.cy); if (d < bd) { bd = d; best = b; } });
        if (best && bd <= s.checkboxCenterPt) {
          out.x = best.x; out.y = best.y; out.w = best.w; out.h = best.h; out.hit = best;
        }
        return out;
      }

      /* 1) 표 칸 — 들어 있는 칸 중 가장 작은 칸을 고릅니다 */
      var cell = null, cd = 1e9, cArea = 1e12;
      (tg.cells || []).forEach(function (c2) {
        var inside = cx >= c2.x - s.cellInsideSlackPt && cx <= c2.x + c2.w + s.cellInsideSlackPt &&
          cy >= c2.y - s.cellInsideSlackPt && cy <= c2.y + c2.h + s.cellInsideSlackPt;
        if (inside && c2.w * c2.h < cArea) { cArea = c2.w * c2.h; cd = 0; cell = c2; }
      });
      if (!cell) {
        (tg.cells || []).forEach(function (c2) { var d = dist(cx, cy, c2.cx, c2.cy); if (d < cd) { cd = d; cell = c2; } });
      }
      if (cell && cd <= s.cellCenterPt) {
        var pad = r.cell.paddingPt;
        var w = Math.min(rect.w, Math.max(s.minFieldPt, cell.w - pad * 2));
        var hh = Math.min(rect.h, Math.max(s.minFieldPt, cell.h - pad * 2));
        out.w = w; out.h = hh;
        out.x = (rect.w > cell.w - pad * 2) ? cell.x + (cell.w - w) / 2 : clamp(rect.x, cell.x + pad, cell.x + cell.w - pad - w);
        out.y = (rect.h > cell.h - pad * 2) ? cell.y + (cell.h - hh) / 2 : clamp(rect.y, cell.y + pad, cell.y + cell.h - pad - hh);
        out.hit = cell;
        return out;
      }

      /* 2) 밑줄 위에 앉히기 */
      var line = null, ld = 1e9;
      (tg.underlines || []).forEach(function (l) {
        if (l.x1 < rect.x + rect.w * 0.2 || l.x0 > rect.x + rect.w * 0.8) return;
        var d = l.y - (rect.y + rect.h);
        if (d >= -s.lineBottomUpPt && d <= s.lineBottomDownPt && Math.abs(d) < ld) { ld = Math.abs(d); line = l; }
      });
      if (line) {
        out.y = line.y - rect.h - 0.4;
        out.hit = { type: 'line', x: line.x0, y: line.y - 1, w: line.x1 - line.x0, h: 2 };
      }

      /* 3) 선(테두리)에 변 맞추기 */
      var dx = null, dxs = 1e9, dxLine = null;
      (tg.vlines || []).forEach(function (v) {
        [[rect.x, 0], [rect.x + rect.w, 0]].forEach(function (pair) {
          var d = v.x - pair[0];
          if (Math.abs(d) <= s.edgePt && Math.abs(d) < dxs) { dxs = Math.abs(d); dx = d; dxLine = v; }
        });
      });
      if (dx != null) out.x = rect.x + dx;

      var dy = null, dys = 1e9, dyLine = null;
      (tg.hlines || []).forEach(function (l2) {
        [[rect.y, 0], [rect.y + rect.h, 0]].forEach(function (pair) {
          var d = l2.y - pair[0];
          if (Math.abs(d) <= s.edgePt && Math.abs(d) < dys) { dys = Math.abs(d); dy = d; dyLine = l2; }
        });
      });
      if (dy != null) out.y = (line ? out.y : rect.y + dy);

      /* 4) 다른 필드와 정렬 */
      var gdx = null, gdxs = 1e9, gx = 0, gxFrom = null;
      (others || []).forEach(function (o) {
        if (o.p !== rect.p && rect.p != null) return;
        var pairsX = [[rect.x, o.x], [rect.x + rect.w / 2, o.x + o.w / 2], [rect.x + rect.w, o.x + o.w]];
        pairsX.forEach(function (pp) {
          var d = pp[1] - pp[0];
          if (Math.abs(d) <= s.guidePt && Math.abs(d) < gdxs) { gdxs = Math.abs(d); gdx = d; gxFrom = pp[1]; }
        });
      });
      if (gdx != null) { out.x = rect.x + gdx; out.guides.push({ axis: 'x', pos: gxFrom }); }

      var gdy = null, gdys = 1e9, gy = 0, gyFrom = null;
      (others || []).forEach(function (o) {
        if (o.p !== rect.p && rect.p != null) return;
        var pairsY = [[rect.y, o.y], [rect.y + rect.h / 2, o.y + o.h / 2], [rect.y + rect.h, o.y + o.h]];
        pairsY.forEach(function (pp) {
          var d = pp[1] - pp[0];
          if (Math.abs(d) <= s.guidePt && Math.abs(d) < gdys) { gdys = Math.abs(d); gdy = d; gyFrom = pp[1]; }
        });
      });
      if (gdy != null) { out.y = (line ? out.y : rect.y + gdy); out.guides.push({ axis: 'y', pos: gyFrom }); }

      return out;
    }

    function resize(tg, rect, kind, others, r, allow, mask) {
      mask = mask || { l: 1, r: 1, t: 1, b: 1 };
      var out = { x: rect.x, y: rect.y, w: rect.w, h: rect.h, guides: [], hit: null };
      if (!allow || !tg) return out;
      var s = r.snap;
      var bestX = 1e9, nx = 0, sideX = '';
      var edgesX = [];
      if (mask.l) edgesX.push(['l', rect.x]);
      if (mask.r) edgesX.push(['r', rect.x + rect.w]);
      (tg.vlines || []).forEach(function (v) {
        edgesX.forEach(function (e) { var d = v.x - e[1]; if (Math.abs(d) <= s.edgePt && Math.abs(d) < Math.abs(bestX)) { bestX = d; nx = v.x; sideX = e[0]; } });
      });
      (others || []).forEach(function (o) {
        if (o.p !== rect.p) return;
        [o.x, o.x + o.w].forEach(function (ox) {
          edgesX.forEach(function (e) { var d = ox - e[1]; if (Math.abs(d) <= s.guidePt && Math.abs(d) < Math.abs(bestX)) { bestX = d; nx = ox; sideX = e[0]; } });
        });
      });
      if (sideX === 'l') { out.x = nx; out.w = rect.x + rect.w - nx; }
      else if (sideX === 'r') { out.w = nx - rect.x; }

      var bestY = 1e9, ny = 0, sideY = '';
      var edgesY = [];
      if (mask.t) edgesY.push(['t', rect.y]);
      if (mask.b) edgesY.push(['b', rect.y + rect.h]);
      (tg.hlines || []).forEach(function (l) {
        edgesY.forEach(function (e) { var d = l.y - e[1]; if (Math.abs(d) <= s.edgePt && Math.abs(d) < Math.abs(bestY)) { bestY = d; ny = l.y; sideY = e[0]; } });
      });
      (others || []).forEach(function (o) {
        if (o.p !== rect.p) return;
        [o.y, o.y + o.h].forEach(function (oy) {
          edgesY.forEach(function (e) { var d = oy - e[1]; if (Math.abs(d) <= s.guidePt && Math.abs(d) < Math.abs(bestY)) { bestY = d; ny = oy; sideY = e[0]; } });
        });
      });
      if (sideY === 't') { out.y = ny; out.h = rect.y + rect.h - ny; }
      else if (sideY === 'b') { out.h = ny - rect.y; }

      if (out.w < s.minFieldPt) { out.w = s.minFieldPt; if (sideX === 'l') out.x = rect.x + rect.w - out.w; }
      if (out.h < s.minFieldPt) { out.h = s.minFieldPt; if (sideY === 't') out.y = rect.y + rect.h - out.h; }
      return out;
    }

    return { analyze: analyze, analyzeBin: analyzeBin, move: move, resize: resize, _ml: mergeLines };
  })();

  function analyzeSourcePage(src, pno) {
    var r = rules();
    return renderPageToCanvas(src, pno, 1588).then(function (cv) {
      var an = document.createElement('canvas');
      an.width = Math.max(200, Math.round(A4W * r.analysis.scalePxPerPt));
      an.height = Math.max(280, Math.round(A4H * r.analysis.scalePxPerPt));
      var ax = an.getContext('2d');
      ax.fillStyle = '#fff'; ax.fillRect(0, 0, an.width, an.height);
      ax.drawImage(cv, 0, 0, an.width, an.height);
      var img = ax.getImageData(0, 0, an.width, an.height).data;
      var t = Snap.analyze(img, an.width, an.height, an.width / A4W, an.height / A4H, r);
      t.scale = an.width / A4W;
      an.width = 0; an.height = 0;
      cv.width = 0; cv.height = 0;
      return t;
    });
  }

  /* =============================================================
     편집기
     ============================================================= */
  var ZOOM = { fit: 'fit', one: 1, big: 1.6 };

  function initState(o) {
    ST = {
      id: o.id || '', name: o.name || '', desc: o.desc || '',
      fields: (o.fields || []).slice(0), pages: (o.pages || []).slice(0),
      bg: o.bg || {}, src: o.src || null, newFile: o.newFile || null,
      dirty: !!o.dirty, sel: null, selT: '', pageIdx: 1, lastPt: null,
      snapOn: true, zoom: 'fit', showCands: false, targets: {},
      ai: {}, compare: { at: '', rulesVersion: 0, pages: {} },
      aiModel: '', aiBusy: false
    };
  }

  function openNew(file, opts) {
    opts = opts || {};
    if (!file) return;
    var isPdf = /pdf/i.test(file.type || '') || /\.pdf$/i.test(file.name || '');
    if (!isPdf && !/^image\//i.test(file.type || '')) { toast_('PDF 또는 이미지 파일을 골라 주세요'); return; }
    if (file.size > 12 * 1024 * 1024) { toast_('서식 파일은 12MB 이하로 올려 주세요'); return; }
    loadRules();
    var rd = new FileReader();
    rd.onload = function () {
      var bytes = new Uint8Array(rd.result);
      var mime = file.type || (isPdf ? 'application/pdf' : 'image/png');
      openSource(bytes, mime, file.name).then(function (src) {
        if (src.pageCount > 30) { toast_('서식은 30쪽까지 올릴 수 있습니다 (이 파일은 ' + src.pageCount + '쪽)'); return; }
        var pages = [];
        for (var i = 0; i < src.pageCount; i++) pages.push({ w: A4W, h: A4H });
        initState({
          id: opts.id || '',
          name: opts.name || (file.name || '').replace(/\.[a-z0-9]+$/i, '').slice(0, 40),
          desc: opts.desc || '', fields: [], pages: pages,
          bg: { fileId: '', name: file.name, mime: mime, kind: src.kind, pages: src.pageCount },
          src: src, newFile: { name: file.name, mime: mime, b64: bytesToB64(bytes) }, dirty: true
        });
        renderEditor();
      }).catch(function () { toast_('서식을 열지 못했습니다. 파일을 확인해 주세요'); });
    };
    rd.readAsArrayBuffer(file);
  }

  function openItem(item) {
    if (!item || !item.doc || !isOverlay(item.doc)) return false;
    loadRules();
    var doc = item.doc;
    initState({
      id: item.id, name: item.name || '', desc: item.desc || '',
      fields: (doc.fields || []).slice(0), pages: (doc.pages || []).slice(0),
      bg: doc.bg || {}, src: null, dirty: false
    });
    var b = document.getElementById('adminbody');
    if (b) b.innerHTML = '<div class="wrap"><div class="card"><div class="muted">서식을 불러오는 중…</div></div></div>';
    loadRef({ fileId: (doc.bg || {}).fileId }).then(function (src) {
      ST.src = src;
      ST.bg.pages = src.pageCount;
      if (!ST.pages.length) { for (var i = 0; i < src.pageCount; i++) ST.pages.push({ w: A4W, h: A4H }); }
      renderEditor();
    }).catch(function () {
      var b2 = document.getElementById('adminbody');
      if (b2) b2.innerHTML = '<div class="wrap"><div class="card"><div class="muted">서식 파일을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</div>' +
        '<div style="margin-top:12px"><button class="btn gray" onclick="EsignEditor.openList()">양식 목록으로</button></div></div></div>';
    });
    return true;
  }

  function markDirty() {
    if (!ST) return;
    ST.dirty = true;
    var d = q('ovDirty');
    if (d) d.textContent = '저장하지 않은 변경';
  }

  function renderEditor() {
    var b = document.getElementById('adminbody');
    if (!b) return;
    b.innerHTML =
      '<div class="ovwrap">' +
      '<div class="ovtop">' +
      '<button class="btn gray sm" id="ovBack">← 양식 목록</button>' +
      '<input class="ovname" id="ovName" maxlength="40" placeholder="양식 이름 (예: 근로계약서)">' +
      '<span class="muted small" id="ovDirty"></span>' +
      '<button class="btn gray sm" id="ovPreview">미리보기</button>' +
      '<button class="btn sm" id="ovSave">저장</button>' +
      '</div>' +
      '<div class="ovtools">' +
      '<div class="grp"><button class="tb on" id="ovSnap">🧲 스냅 ON</button>' +
      '<button class="tb" id="ovCands">로컬 후보 보기</button></div>' +
      '<div class="grp flds">' +
      '<select id="ovVar">' + STD_VARS.map(function (v) { return '<option value="' + esc_(v) + '">' + esc_(v) + '</option>'; }).join('') + '<option value="__custom">직접 입력…</option></select>' +
      '<button class="tb add" id="ovAddAuto">+ 자동입력</button>' +
      '<button class="tb add" id="ovAddChk">+ 체크박스</button>' +
      '<button class="tb add" id="ovAddText">+ 글쓰기</button>' +
      '<button class="tb add" id="ovAddSign">+ 서명란</button>' +
      '</div>' +
      '<div class="grp ai"><button class="tb" id="ovAi">✨ AI 자리 추천 비교</button></div>' +
      '<div class="grp"><button class="tb" id="ovFit">맞춤</button><button class="tb" id="ov100">100%</button><button class="tb" id="ovBig">확대</button></div>' +
      '<div class="grp"><button class="tb" id="ovReplace">서식 다시 올리기</button></div>' +
      '</div>' +
      '<div class="ovcanvas" id="ovCanvas"><div class="ovpages" id="ovPages"><div class="muted" style="padding:20px">서식을 불러오는 중…</div></div></div>' +
      '<div class="ovinspect hidden" id="ovInspect"></div>' +
      '<div class="ovai hidden" id="ovAiPanel"></div>' +
      '<input type="file" accept="application/pdf,image/*,.pdf" id="ovFile" style="display:none">' +
      '</div>';

    q('ovName').value = ST.name || '';
    q('ovBack').addEventListener('click', function () {
      if (ST.dirty && !confirm('저장하지 않은 변경이 있습니다. 목록으로 돌아갈까요?')) return;
      if (window.EsignEditor) EsignEditor.openList();
    });
    q('ovName').addEventListener('input', function () { ST.name = this.value; markDirty(); });
    q('ovPreview').addEventListener('click', preview);
    q('ovSave').addEventListener('click', save);
    q('ovSnap').addEventListener('click', function () {
      ST.snapOn = !ST.snapOn;
      this.classList.toggle('on', ST.snapOn);
      this.textContent = ST.snapOn ? '🧲 스냅 ON' : '🧲 스냅 OFF';
      toast_(ST.snapOn ? '스냅을 켰습니다 (Shift/Alt 를 누르고 끌면 잠시 꺼짐)' : '스냅을 껐습니다 — 자유롭게 배치하세요');
    });
    q('ovCands').addEventListener('click', function () {
      ST.showCands = !ST.showCands;
      this.classList.toggle('on', ST.showCands);
      drawCandidates();
    });
    q('ovAddAuto').addEventListener('click', function () {
      var v = q('ovVar').value;
      if (v === '__custom') {
        v = (prompt('자동입력 이름 (예: 관리사명, 계좌번호)', '') || '').trim().replace(/[{}]/g, '').slice(0, 20);
        if (!v) return;
        if (!/^[가-힣a-zA-Z0-9 _-]{1,20}$/.test(v)) { toast_('이름은 한글·영문·숫자로 20자 이내로 적어 주세요'); return; }
        if (!q('ovVar').querySelector('option[value="' + v + '"]')) {
          var o = document.createElement('option'); o.value = v; o.textContent = v;
          q('ovVar').insertBefore(o, q('ovVar').lastElementChild);
        }
      }
      addField('auto', { varName: v });
    });
    q('ovAddChk').addEventListener('click', function () { addField('check'); });
    q('ovAddText').addEventListener('click', function () { addField('text'); });
    q('ovAddSign').addEventListener('click', function () { addField('sign'); });
    q('ovAi').addEventListener('click', openAiPanel);
    q('ovFit').addEventListener('click', function () { ST.zoom = 'fit'; layoutEditor(); });
    q('ov100').addEventListener('click', function () { ST.zoom = 1; layoutEditor(); });
    q('ovBig').addEventListener('click', function () { ST.zoom = 1.6; layoutEditor(); });
    q('ovReplace').addEventListener('click', function () { q('ovFile').click(); });
    q('ovFile').addEventListener('change', function (e) {
      var f = Array.prototype.slice.call(e.target.files || [])[0];
      e.target.value = '';
      if (!f) return;
      if (ST.fields.length && !confirm('서식을 바꾸면 지금 배치한 필드 ' + ST.fields.length + '개가 모두 지워집니다. 계속할까요?')) return;
      openNew(f, { name: ST.name, id: ST.id, desc: ST.desc });
    });
    window.addEventListener('resize', function () { layoutEditor(); });

    renderPages();
  }

  function renderPages() {
    var box = q('ovPages');
    if (!box) return;
    box.innerHTML = '<div class="muted" style="padding:20px">서식을 그리는 중…</div>';
    var src = ST.src, r = rules();
    var chain = Promise.resolve();
    var n = src ? src.pageCount : 0;
    var out = [];
    for (var i = 0; i < n; i++) {
      (function (pno) {
        chain = chain.then(function () {
          return pageInfo(src, pno, 1588, edKey()).then(function (info) {
            out.push({ p: pno, url: info.url, targets: info.targets });
          });
        });
      })(i + 1);
    }
    chain.then(function () {
      box.innerHTML = '';
      out.forEach(function (pm) {
        ST.targets[pm.p] = pm.targets;
        var wrap = ce_('<div class="ov-pagewrap">' +
          '<div class="ov-page"><img class="ov-bg" alt="서식 ' + pm.p + '쪽"><div class="ov-fields"></div><div class="ov-guides"></div></div>' +
          '<div class="ov-pglabel">' + pm.p + ' / ' + out.length + '</div></div>');
        wrap.querySelector('.ov-bg').src = pm.url;
        wrap.setAttribute('data-p', pm.p);
        box.appendChild(wrap);
        var pageEl = wrap.querySelector('.ov-page');
        pageEl.addEventListener('pointerdown', function (e) {
          if (e.target.classList.contains('ov-bg') || e.target.classList.contains('ov-page')) {
            ST.pageIdx = pm.p;
            var pt = ptAt(pageEl, e.clientX, e.clientY);
            ST.lastPt = { p: pm.p, x: pt.x, y: pt.y };
            clearSel();
          }
        });
        (ST.fields || []).filter(function (f) { return f.p === pm.p; }).forEach(function (f) {
          pageEl.querySelector('.ov-fields').appendChild(fieldEl(f, pageEl, pm.targets));
        });
      });
      drawCandidates();
      layoutEditor();
      updateGuides(null, null);
    }).catch(function (e) {
      box.innerHTML = '<div class="muted" style="padding:20px">서식을 표시하지 못했습니다. ' + esc_(String((e && e.message) || e)) + '</div>';
    });
  }

  function layoutEditor() {
    var canvas = q('ovCanvas');
    if (!canvas) return;
    var fitK = Math.min(1, Math.max(0.3, (canvas.clientWidth - 18) / PAGE_PX));
    var k = ST.zoom === 'fit' ? fitK : (ST.zoom === 'big' ? Math.max(1.2, fitK * 1.8) : 1);
    document.querySelectorAll('#ovPages .ov-pagewrap').forEach(function (w) {
      w.style.width = Math.round(PAGE_PX * k) + 'px';
      w.style.height = Math.round(A4H * K * k) + 'px';
      var pg = w.querySelector('.ov-page');
      if (pg) pg.style.transform = 'scale(' + k + ')';
    });
    document.querySelectorAll('#ovPages .ov-pagewrap').forEach(function (w) { w.setAttribute('data-k', String(k)); });
  }

  function ptAt(pageEl, cx, cy) {
    var r = pageEl.getBoundingClientRect();
    var k = r.width / PAGE_PX;
    return { x: (cx - r.left) / k / K, y: (cy - r.top) / k / K };
  }
  function pxPt(pageEl) {   // 화면 1px 당 pt
    var r = pageEl.getBoundingClientRect();
    return PAGE_PX / (r.width || PAGE_PX) / K;
  }

  function fieldEl(f, pageEl, targets) {
    var d = ce_('<div class="ovf ovf-' + f.t + '" data-fid="' + f.id + '">' +
      '<div class="ovf-hit"></div><div class="ovf-box"></div><span class="ovf-lb"></span>' +
      '<i class="ovh nw" data-h="nw"></i><i class="ovh ne" data-h="ne"></i><i class="ovh sw" data-h="sw"></i><i class="ovh se" data-h="se"></i></div>');
    applyPos(d, f);
    labelOf(d, f);
    bindField(d, f, pageEl);
    return d;
  }
  function applyPos(el, f) {
    el.style.left = (f.x * K).toFixed(2) + 'px';
    el.style.top = (f.y * K).toFixed(2) + 'px';
    el.style.width = Math.max(3, f.w * K).toFixed(2) + 'px';
    el.style.height = Math.max(3, f.h * K).toFixed(2) + 'px';
  }
  function labelOf(el, f) {
    var lb = el.querySelector('.ovf-lb');
    var t = f.t === 'auto' ? ('{{' + (f.var || '') + '}}') : f.t === 'check' ? (f.label || '□ 체크') : f.t === 'text' ? (f.ph || f.label || '글쓰기') : (f.label || '서명');
    lb.textContent = t;
  }

  function bindField(el, f, pageEl) {
    el.addEventListener('pointerdown', function (e) {
      if (e.button && e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      selectField(f.id, el);
      var handle = e.target.getAttribute && e.target.getAttribute('data-h');
      var start = { cx: e.clientX, cy: e.clientY, x: f.x, y: f.y, w: f.w, h: f.h };
      var others = ST.fields.filter(function (o) { return o.id !== f.id && o.p === f.p; });
      var tg = ST.targets[f.p] || null;
      var guidedOnce = false;
      function onMove(ev) {
        var kpt = pxPt(pageEl);
        var dx = (ev.clientX - start.cx) * kpt, dy = (ev.clientY - start.cy) * kpt;
        var allow = ST.snapOn && !ev.shiftKey && !ev.altKey;
        var rect, out;
        if (handle) {
          rect = { x: start.x, y: start.y, w: start.w, h: start.h, p: f.p };
          if (handle.indexOf('w') >= 0) { rect.x = start.x + dx; rect.w = start.w - dx; }
          if (handle.indexOf('e') >= 0) { rect.w = start.w + dx; }
          if (handle.indexOf('n') >= 0) { rect.y = start.y + dy; rect.h = start.h - dy; }
          if (handle.indexOf('s') >= 0) { rect.h = start.h + dy; }
          if (rect.w < 4) { rect.w = 4; }
          if (rect.h < 4) { rect.h = 4; }
          out = Snap.resize(tg, rect, f.t, others, rules(), allow,
            { l: handle.indexOf('w') >= 0 ? 1 : 0, r: handle.indexOf('e') >= 0 ? 1 : 0, t: handle.indexOf('n') >= 0 ? 1 : 0, b: handle.indexOf('s') >= 0 ? 1 : 0 });
        } else {
          rect = { x: start.x + dx, y: start.y + dy, w: start.w, h: start.h, p: f.p };
          out = Snap.move(tg, rect, f.t, others, rules(), allow);
        }
        f.x = out.x; f.y = out.y; f.w = out.w; f.h = out.h;
        applyPos(el, f);
        updateGuides(pageEl, out);
        markDirty();
      }
      function onUp() {
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        document.removeEventListener('pointercancel', onUp);
        updateGuides(pageEl, null);
        syncInspector();
      }
      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
      document.addEventListener('pointercancel', onUp);
    });
  }

  function updateGuides(pageEl, out) {
    if (!pageEl) {
      document.querySelectorAll('#ovPages .ov-guides').forEach(function (g) { g.innerHTML = ''; });
      return;
    }
    var g = pageEl.querySelector('.ov-guides');
    if (!g) return;
    g.innerHTML = '';
    if (!out) return;
    (out.guides || []).forEach(function (gd) {
      var d = document.createElement('div');
      d.className = 'ov-guide ' + gd.axis;
      if (gd.axis === 'x') d.style.left = (gd.pos * K).toFixed(1) + 'px';
      else d.style.top = (gd.pos * K).toFixed(1) + 'px';
      g.appendChild(d);
    });
    if (out.hit) {
      var h = document.createElement('div');
      h.className = 'ov-hitbox';
      h.style.left = (out.hit.x * K).toFixed(1) + 'px';
      h.style.top = (out.hit.y * K).toFixed(1) + 'px';
      h.style.width = Math.max(4, out.hit.w * K).toFixed(1) + 'px';
      h.style.height = Math.max(2, out.hit.h * K).toFixed(1) + 'px';
      g.appendChild(h);
    }
  }

  function drawCandidates() {
    document.querySelectorAll('#ovPages .ov-pagewrap').forEach(function (w) {
      var p = Number(w.getAttribute('data-p'));
      var page = w.querySelector('.ov-page');
      var host = page.querySelector('.ov-cands');
      if (!host) { host = document.createElement('div'); host.className = 'ov-cands'; host.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2'; page.insertBefore(host, page.querySelector('.ov-guides')); }
      host.innerHTML = '';
      drawAiBoxes(host, p);
      if (!ST.showCands) return;
      var tg = ST.targets[p];
      if (!tg) return;
      (tg.cells || []).forEach(function (c) {
        var d = document.createElement('div'); d.className = 'ov-candbox cell';
        d.style.left = (c.x * K) + 'px'; d.style.top = (c.y * K) + 'px';
        d.style.width = (c.w * K) + 'px'; d.style.height = (c.h * K) + 'px';
        host.appendChild(d);
      });
      (tg.boxes || []).forEach(function (b) {
        var d = document.createElement('div'); d.className = 'ov-candbox';
        d.style.left = (b.x * K) + 'px'; d.style.top = (b.y * K) + 'px';
        d.style.width = (b.w * K) + 'px'; d.style.height = (b.h * K) + 'px';
        host.appendChild(d);
      });
      (tg.underlines || []).forEach(function (l) {
        var d = document.createElement('div'); d.className = 'ov-candbox line';
        d.style.left = (l.x0 * K) + 'px'; d.style.top = (l.y * K) + 'px';
        d.style.width = ((l.x1 - l.x0) * K) + 'px';
        host.appendChild(d);
      });
    });
  }
  function drawAiBoxes(host, p) {
    var a = ST.ai[p];
    if (!a || !a.length) return;
    a.forEach(function (f) {
      var d = document.createElement('div'); d.className = 'ov-aibox';
      d.style.left = (f.x * K) + 'px'; d.style.top = (f.y * K) + 'px';
      d.style.width = Math.max(4, f.w * K) + 'px'; d.style.height = Math.max(4, f.h * K) + 'px';
      var b = document.createElement('b'); b.textContent = 'AI ' + (f.label || f.type);
      d.appendChild(b);
      host.appendChild(d);
    });
  }

  function pageElOf(p) {
    return document.querySelector('#ovPages .ov-pagewrap[data-p="' + p + '"] .ov-page');
  }

  function addField(kind, extra) {
    extra = extra || {};
    var p = (ST.lastPt && ST.lastPt.p) || ST.pageIdx || 1;
    var d = rules().defaults;
    var f = {
      id: uid_(), t: kind, p: p, req: kind === 'text' || kind === 'sign',
      label: kind === 'sign' ? '서명' : '', ph: kind === 'text' ? '내용' : '',
      var: kind === 'auto' ? (extra.varName || '이름') : '',
      size: d.fontSizePt || 10, lines: 1, all: kind === 'sign', def: false,
      src: 'manual'
    };
    if (kind === 'check') { f.w = d.checkSizePt || 9; f.h = d.checkSizePt || 9; f.req = false; }
    else if (kind === 'text') { f.w = d.textWidthPt || 120; f.h = d.textHeightPt || 18; }
    else if (kind === 'sign') { f.w = d.signWidthPt || 130; f.h = d.signHeightPt || 45; }
    else { f.w = d.textWidthPt || 120; f.h = d.textHeightPt || 18; }
    var base = ST.lastPt && ST.lastPt.p === p ? ST.lastPt : { x: A4W / 2 - f.w / 2, y: A4H / 2 - f.h / 2 };
    f.x = base.x; f.y = base.y;
    /* 만들자마자 가까운 칸/네모에 붙입니다 */
    var tg = ST.targets[p];
    if (tg) {
      var out = Snap.move(tg, { x: f.x, y: f.y, w: f.w, h: f.h, p: p }, kind, ST.fields.filter(function (o) { return o.p === p; }), rules(), true);
      if (out.hit) { f.x = out.x; f.y = out.y; f.w = out.w; f.h = out.h; }
    }
    ST.fields.push(f);
    var pageEl = pageElOf(p);
    if (pageEl) {
      var el = fieldEl(f, pageEl, tg);
      pageEl.querySelector('.ov-fields').appendChild(el);
      selectField(f.id, el);
    }
    markDirty();
    drawCandidates();
  }

  function findField(id) {
    for (var i = 0; i < ST.fields.length; i++) if (ST.fields[i].id === id) return ST.fields[i];
    return null;
  }
  function selectField(id, el) {
    clearSel();
    ST.sel = id;
    var f = findField(id);
    if (!f) return;
    ST.pageIdx = f.p;
    if (el) el.classList.add('sel');
    else {
      var e2 = document.querySelector('#ovPages .ovf[data-fid="' + id + '"]');
      if (e2) e2.classList.add('sel');
    }
    inspector(f);
  }
  function clearSel() {
    document.querySelectorAll('#ovPages .ovf.sel').forEach(function (n) { n.classList.remove('sel'); });
    ST.sel = null;
    var box = q('ovInspect');
    if (box) { box.classList.add('hidden'); box.innerHTML = ''; }
  }

  function inspector(f) {
    var box = q('ovInspect');
    if (!box) return;
    box.classList.remove('hidden');
    var name = f.t === 'auto' ? '자동입력' : f.t === 'check' ? '체크박스' : f.t === 'text' ? '글쓰기' : '서명란';
    var h = '<div class="inshead">' + name + ' <span class="chip">' + f.p + '쪽</span><span class="muted small" style="margin-left:auto">' + Math.round(f.x) + ',' + Math.round(f.y) + ' · ' + Math.round(f.w) + '×' + Math.round(f.h) + 'pt</span></div>';
    if (f.t === 'auto') {
      h += '<div class="insrow"><label>자동입력</label><input id="ovInsVar" value="' + esc_(f.var || '') + '" maxlength="20"></div>';
    } else {
      h += '<div class="insrow"><label>' + (f.t === 'text' ? '안내문구' : '라벨') + '</label><input id="ovInsLabel" value="' + esc_(f.t === 'text' ? (f.ph || '') : (f.label || '')) + '" maxlength="30"></div>';
      h += '<div class="insrow"><label>너비</label><input id="ovInsW" type="number" min="4" max="560" step="1" value="' + Math.round(f.w) + '"><span class="muted small">pt</span></div>';
      h += '<div class="insrow"><label>높이</label><input id="ovInsH" type="number" min="4" max="800" step="1" value="' + Math.round(f.h) + '"><span class="muted small">pt</span></div>';
      if (f.t === 'text') h += '<div class="insrow"><label>글자크기</label><input id="ovInsSize" type="number" min="5" max="30" step="1" value="' + Math.round(f.size || 10) + '"><span class="muted small">pt</span></div>';
      if (f.t === 'text') h += '<div class="insrow"><label>줄 수</label><input id="ovInsLines" type="number" min="1" max="8" value="' + (f.lines || 1) + '"><span class="muted small">2줄 이상은 여러 줄 입력</span></div>';
      h += '<div class="insrow"><label>필수</label><input id="ovInsReq" type="checkbox"' + (f.req ? ' checked' : '') + '></div>';
      if (f.t === 'check') h += '<div class="insrow"><label>기본 체크</label><input id="ovInsDef" type="checkbox"' + (f.def ? ' checked' : '') + '></div>';
      if (f.t === 'sign') h += '<div class="insrow"><label>일괄 서명</label><input id="ovInsAll" type="checkbox"' + (f.all ? ' checked' : '') + '><span class="muted small">한 번 서명으로 모든 서명란에 적용</span></div>';
    }
    h += '<div class="insbtns"><button class="btn gray sm left" id="ovInsDup">복제</button>' +
      '<button class="btn del sm" id="ovInsDel">삭제</button>' +
      '<button class="btn gray sm" id="ovInsClose">닫기</button></div>';
    box.innerHTML = h;
    function elOf() { return document.querySelector('#ovPages .ovf[data-fid="' + f.id + '"]'); }
    function refresh() {
      var e = elOf();
      if (e) { applyPos(e, f); labelOf(e, f); }
      markDirty();
    }
    if (f.t === 'auto') {
      box.querySelector('#ovInsVar').addEventListener('input', function () { f.var = this.value.replace(/[{}]/g, '').slice(0, 20); refresh(); });
    } else {
      box.querySelector('#ovInsLabel').addEventListener('input', function () {
        if (f.t === 'text') f.ph = this.value; else f.label = this.value;
        refresh();
      });
      box.querySelector('#ovInsW').addEventListener('input', function () { f.w = clamp(Number(this.value) || f.w, 4, 560); refresh(); });
      box.querySelector('#ovInsH').addEventListener('input', function () { f.h = clamp(Number(this.value) || f.h, 4, 800); refresh(); });
      var sz = box.querySelector('#ovInsSize');
      if (sz) sz.addEventListener('input', function () { f.size = clamp(Number(this.value) || 10, 5, 30); });
      var ln = box.querySelector('#ovInsLines');
      if (ln) ln.addEventListener('input', function () { f.lines = clamp(Number(this.value) || 1, 1, 8); });
      box.querySelector('#ovInsReq').addEventListener('change', function () { f.req = this.checked; markDirty(); });
      var df = box.querySelector('#ovInsDef');
      if (df) df.addEventListener('change', function () { f.def = this.checked; markDirty(); });
      var al = box.querySelector('#ovInsAll');
      if (al) al.addEventListener('change', function () { f.all = this.checked; markDirty(); });
    }
    box.querySelector('#ovInsDel').addEventListener('click', function () {
      ST.fields = ST.fields.filter(function (o) { return o.id !== f.id; });
      var e = elOf(); if (e) e.remove();
      clearSel(); markDirty(); drawCandidates();
    });
    box.querySelector('#ovInsDup').addEventListener('click', function () {
      var c = JSON.parse(JSON.stringify(f));
      c.id = uid_(); c.x = Math.min(A4W - c.w, f.x + 10); c.y = Math.min(A4H - c.h, f.y + 10); c.src = 'manual';
      ST.fields.push(c);
      var pe = pageElOf(c.p);
      if (pe) pe.querySelector('.ov-fields').appendChild(fieldEl(c, pe, ST.targets[c.p]));
      markDirty(); drawCandidates();
    });
    box.querySelector('#ovInsClose').addEventListener('click', clearSel);
  }
  function syncInspector() {
    var f = ST.sel ? findField(ST.sel) : null;
    if (f) inspector(f);
  }

  /* ── 제미나이 자리 추천(보조) + 비교 ────────────────────── */
  function openAiPanel() {
    var box = q('ovAiPanel');
    if (!box) return;
    box.classList.remove('hidden');
    renderAiPanel();
  }
  function closeAiPanel() { var b = q('ovAiPanel'); if (b) b.classList.add('hidden'); }

  function aiFieldsOf(p) { return ST.ai[p] || []; }

  function overlapArea(a, b) {
    var x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    var y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return x * y;
  }
  function containsPt(r, x, y) { return x >= r.x - 2 && x <= r.x + r.w + 2 && y >= r.y - 2 && y <= r.y + r.h + 2; }

  function comparePage(p) {
    var tg = ST.targets[p] || { boxes: [], cells: [], underlines: [], hlines: [], vlines: [] };
    var ai = aiFieldsOf(p);
    var used = {};
    var matched = [], aiOnly = [];
    ai.forEach(function (a) {
      var pool = [];
      (tg.boxes || []).forEach(function (b, i) { pool.push({ kind: 'check', i: i, r: b }); });
      (tg.cells || []).forEach(function (c, i) { pool.push({ kind: 'cell', i: i, r: c }); });
      var best = null, bestScore = 1e9;
      pool.forEach(function (o) {
        if (a.t === 'check' && o.kind !== 'check') return;
        if (a.t !== 'check' && o.kind === 'check') return;
        var score = 1e9;
        if (containsPt(o.r, a.cx, a.cy) || containsPt(a, o.r.cx, o.r.cy)) score = 0;
        else {
          var ov = overlapArea(a, o.r);
          var minA = Math.min(a.w * a.h, o.r.w * o.r.h) || 1;
          if (ov / minA >= 0.3) score = 1;
          else {
            var d = Math.sqrt((a.cx - o.r.cx) * (a.cx - o.r.cx) + (a.cy - o.r.cy) * (a.cy - o.r.cy));
            if (d <= 26) score = 2;
          }
        }
        if (score < bestScore || (score === bestScore && best && o.r.w * o.r.h < best.r.w * best.r.h)) { bestScore = score; best = o; }
      });
      if (best && bestScore <= 2) { matched.push({ ai: a, local: best, dist: bestScore }); used[best.kind + best.i] = 1; }
      else aiOnly.push(a);
    });
    var localOnly = [];
    (tg.boxes || []).forEach(function (b, i) { if (!used['check' + i]) localOnly.push({ kind: 'check', x: b.x, y: b.y, w: b.w, h: b.h }); });
    (tg.cells || []).forEach(function (c, i) { if (!used['cell' + i]) localOnly.push({ kind: 'cell', x: c.x, y: c.y, w: c.w, h: c.h }); });
    var out = {
      page: p,
      local: { boxes: (tg.boxes || []).length, cells: (tg.cells || []).length, underlines: (tg.underlines || []).length },
      ai: { model: ST.aiModel || '', count: ai.length },
      diff: { matched: matched.length, aiOnly: aiOnly.length, localOnly: localOnly.length },
      matched: matched, aiOnly: aiOnly, localOnly: localOnly.slice(0, 200)
    };
    ST.compare.pages[p] = out;
    return out;
  }

  function renderAiPanel() {
    var box = q('ovAiPanel');
    if (!box) return;
    loadRules();
    var p = ST.pageIdx || 1;
    var tg = ST.targets[p] || { boxes: [], cells: [], underlines: [] };
    var ai = aiFieldsOf(p);
    var d = ai.length ? comparePage(p) : null;
    var h = '<h4>✨ AI 자리 추천 비교 <span class="badge purple">보조</span>' +
      '<button class="linkbtn" id="ovAiClose" style="margin-left:auto">닫기</button></h4>' +
      '<div class="sub">자체 스냅 엔진은 <b>외부 호출 없이</b> 네모 칸·표 칸·밑줄을 찾습니다. 제미나이는 글자 라벨을 읽어 자리를 추천하는 <b>비교용</b> 보조입니다.</div>' +
      '<div class="sec"><div class="row"><b>이 쪽 자체 감지</b><span class="muted">' + p + '쪽</span></div>' +
      '<div class="row"><span class="badge blue">네모 칸 ' + (tg.boxes || []).length + '</span>' +
      '<span class="badge blue">표 칸 ' + (tg.cells || []).length + '</span>' +
      '<span class="badge blue">밑줄 ' + (tg.underlines || []).length + '</span></div></div>';
    h += '<div class="sec"><div class="row"><b>제미나이 추천</b><span class="muted">' + (ST.aiBusy ? '<span class="spin"></span>' : (ai.length ? ai.length + '개' : '아직 없음')) + '</span></div>';
    if (ai.length) {
      ai.forEach(function (a, i) {
        var m = d ? d.matched.filter(function (x) { return x.ai === a; }).length : 0;
        h += '<div class="row"><span class="badge ' + (m ? 'green' : 'purple') + '">' + (a.t || '?') + '</span>' +
          '<b>' + esc_(a.label || '(라벨 없음)') + '</b>' +
          '<span class="muted">' + Math.round(a.x) + ',' + Math.round(a.y) + '</span></div>';
      });
      h += '<div class="row"><span class="badge green">일치 ' + d.diff.matched + '</span><span class="badge purple">AI만 ' + d.diff.aiOnly + '</span><span class="badge blue">로컬만 ' + d.diff.localOnly + '</span></div>';
    }
    h += '<div class="acts"><button class="btn sm" id="ovAiRun"' + (ST.aiBusy ? ' disabled' : '') + '>' + (ai.length ? '이 쪽 다시 읽기' : '이 쪽 AI 추천 받기') + '</button>' +
      (ai.length ? '<button class="btn gray sm" id="ovAiAdd">AI 추천 필드로 넣기</button>' : '') +
      '<button class="btn gray sm" id="ovAiCands">로컬 후보 보기</button></div></div>';
    h += '<div class="sec sub">비교 결과는 [저장]할 때 <b>OCR_비교로그</b>와 드라이브 학습 폴더에 함께 기록됩니다.</div>';
    box.innerHTML = h;
    box.querySelector('#ovAiClose').addEventListener('click', closeAiPanel);
    box.querySelector('#ovAiCands').addEventListener('click', function () {
      ST.showCands = !ST.showCands;
      var cb = q('ovCands'); if (cb) cb.classList.toggle('on', ST.showCands);
      drawCandidates();
    });
    var run = box.querySelector('#ovAiRun');
    if (run) run.addEventListener('click', function () { runAi(p); });
    var add = box.querySelector('#ovAiAdd');
    if (add) add.addEventListener('click', function () { addAiFields(p); });
  }

  function runAi(p) {
    if (ST.aiBusy) return;
    var src = ST.src;
    if (!src) { toast_('서식을 먼저 불러와 주세요'); return; }
    ST.aiBusy = true; renderAiPanel();
    pageJpeg(src, p, 1500, edKey()).then(function (url) {
      var m = /^data:(image\/[a-z]+);base64,(.*)$/.exec(url);
      if (!m) throw new Error('no_image');
      return window.api({ action: 'ocrFields', sid: window.SID, mime: 'image/jpeg', data: m[2], page: p });
    }).then(function (r) {
      ST.aiBusy = false;
      if (!r || !r.ok) { toast_(aiError(r)); renderAiPanel(); return; }
      var list = (r.fields || []).map(function (f) {
        var x = Number(f.x) || 0, y = Number(f.y) || 0, w = Number(f.w) || 0, h = Number(f.h) || 0;
        /* 0~1000 정규화 좌표 → A4 pt */
        var sc = (Math.abs(x) <= 1000 && Math.abs(y) <= 1000 && Math.abs(w) <= 1000 && Math.abs(h) <= 1000 && (f.scale == null || f.scale === 1000)) ? 1000 : (f.scale || 1000);
        var o = {
          label: String(f.label || '').slice(0, 40), t: String(f.type || 'text'),
          x: x / sc * A4W, y: y / sc * A4H, w: Math.max(4, w / sc * A4W), h: Math.max(4, h / sc * A4H)
        };
        o.cx = o.x + o.w / 2; o.cy = o.y + o.h / 2;
        return o;
      });
      ST.ai[p] = list; ST.aiModel = r.model || '';
      comparePage(p);
      renderAiPanel();
      drawCandidates();
      toast_('AI 추천 ' + list.length + '개 · 자체 감지와 비교했습니다');
    }).catch(function (e) {
      ST.aiBusy = false;
      toast_(aiError(e));
      renderAiPanel();
    });
  }
  function aiError(r) {
    var c = String((r && (r.error || r.message)) || (r && r.message) || r || '');
    if (/forbidden|unauthorized/.test(c)) return 'AI 추천을 사용할 수 없습니다';
    if (/gemini_key/.test(c)) return 'AI 키가 설정되지 않았습니다';
    if (/ocr_failed|server_error|timeout/.test(c)) return 'AI 추천 서버가 응답하지 않았습니다 — 자체 엔진은 그대로 사용할 수 있습니다';
    if (/Failed to fetch|network|Load failed/i.test(c)) return '인터넷 연결을 확인해 주세요';
    return 'AI 추천을 받지 못했습니다';
  }

  function addAiFields(p) {
    var list = aiFieldsOf(p);
    if (!list.length) return;
    var added = 0;
    list.forEach(function (a) {
      var t = (a.t === 'sign' || a.t === 'check' || a.t === 'auto') ? a.t : (/서명|날인|사인/.test(a.label) ? 'sign' : (/동의|체크/.test(a.label) ? 'check' : 'text'));
      var label = a.label || (t === 'sign' ? '서명' : t === 'text' ? '내용' : '');
      var f = {
        id: uid_(), t: t, p: p, x: a.x, y: a.y, w: Math.max(t === 'check' ? 8 : 30, a.w), h: Math.max(t === 'check' ? 8 : 12, a.h),
        label: t === 'sign' ? (label || '서명') : label, ph: t === 'text' ? label : '',
        var: t === 'auto' ? guessVar(label) : '', size: rules().defaults.fontSizePt || 10,
        lines: 1, all: t === 'sign', req: t === 'text' || t === 'sign', def: false, src: 'ai'
      };
      ST.fields.push(f);
      var pe = pageElOf(p);
      if (pe) pe.querySelector('.ov-fields').appendChild(fieldEl(f, pe, ST.targets[p]));
      added++;
    });
    markDirty(); drawCandidates();
    toast_('AI 추천 ' + added + '개를 필드로 넣었습니다 — 필요 없는 것은 지워 주세요');
  }
  function guessVar(label) {
    var s = String(label || '');
    if (/성명|이름|신청인|이용자|산모/.test(s)) return '이름';
    if (/연락처|전화|휴대/.test(s)) return '연락처';
    if (/주소/.test(s)) return '주소';
    if (/생년|생일/.test(s)) return '생년월일';
    if (/시작/.test(s)) return '시작일';
    if (/종료/.test(s)) return '종료일';
    if (/기간/.test(s)) return '기간';
    if (/금액|요금/.test(s)) return '금액';
    if (/작성일|날짜/.test(s)) return '작성일';
    return s.slice(0, 20) || '이름';
  }

  /* ── 미리보기 ─────────────────────────────────────────── */
  function preview() {
    if (!ST.src) return;
    var doc = docOf();
    var host = ce_('<div class="sheet pvsheet"><div class="panel pvpanel"><div class="pvhead"><div style="flex:1">' +
      '<div class="pvtitle">미리보기</div><div class="muted small">' + esc_(ST.name || '양식') + ' · 수신자 화면(예시 값)</div></div>' +
      '<button class="btn gray pvclose" id="ovPvClose">닫기</button></div><div class="pvbody" id="ovPvBody"></div></div></div>');
    document.body.appendChild(host);
    var sample = {
      name: '홍길동', phone: '010-0000-0000', address: '대전광역시 유성구 대학로 99', birth: '1990-01-01',
      start: '2026-12-01', end: '2026-12-20', prefill: { 금액: '1,000,000' }
    };
    renderPreview(host.querySelector('#ovPvBody'), doc, sample);
    host.querySelector('#ovPvClose').addEventListener('click', function () { host.remove(); });
  }

  function renderPreview(box, doc, ct) {
    box.innerHTML = '<div class="muted" style="padding:10px">미리보기를 준비하는 중…</div>';
    var src = ST.src;
    var key = edKey();
    var pgs = pagesOf(doc);
    Promise.all(pgs.map(function (p) { return pageJpeg(src, p, 1400, key); })).then(function (urls) {
      box.innerHTML = '';
      var wrap = ce_('<div class="docwrap"><div class="pages ov-pages"></div></div>');
      box.appendChild(wrap);
      var host = wrap.querySelector('.ov-pages');
      var S = { checks: {}, signs: {}, texts: {} };
      doc.fields.forEach(function (f) {
        if (f.t === 'check' && f.def) S.checks[f.id] = true;
      });
      pgs.forEach(function (p, i) {
        var fr = ce_('<div class="ov-frame"><div class="ov-sheet"><img class="ov-bgimg" alt=""><div class="ov-ro-layer"></div></div></div>');
        fr.querySelector('img').src = urls[i];
        host.appendChild(fr);
        renderFields(fr.querySelector('.ov-sheet'), doc, ct, p, S, true, null);
      });
      layoutOv(box);
      setTimeout(function () { layoutOv(box); }, 80);
    });
  }

  /* 문서 저장용 doc 만들기 */
  function docOf() {
    return {
      v: 2, mode: 'overlay',
      bg: {
        fileId: (ST.bg && ST.bg.fileId) || '', name: (ST.bg && ST.bg.name) || '', mime: (ST.bg && ST.bg.mime) || '',
        kind: (ST.bg && ST.bg.kind) || '', pages: (ST.src && ST.src.pageCount) || (ST.pages || []).length
      },
      pages: (ST.pages && ST.pages.length ? ST.pages : pagesOf({ bg: ST.bg }).map(function () { return { w: A4W, h: A4H }; })),
      fields: ST.fields.map(function (f) {
        return {
          id: f.id, t: f.t, p: f.p,
          x: Math.round(f.x * 10) / 10, y: Math.round(f.y * 10) / 10, w: Math.round(f.w * 10) / 10, h: Math.round(f.h * 10) / 10,
          label: f.label || '', ph: f.ph || '', var: f.var || '', req: !!f.req,
          size: f.size || 10, lines: f.lines || 1, all: f.all !== false, def: !!f.def, src: f.src || ''
        };
      })
    };
  }

  function comparePayload() {
    var any = false;
    Object.keys(ST.ai || {}).forEach(function (k) { if ((ST.ai[k] || []).length) any = true; });
    if (!any) return null;
    var out = { at: new Date().toISOString(), rulesVersion: (rules().version || 0), engine: 'local-snap', pages: [] };
    Object.keys(ST.compare.pages || {}).forEach(function (k) {
      var c = ST.compare.pages[k];
      out.pages.push({
        page: c.page, local: c.local, ai: c.ai, diff: c.diff,
        aiFields: (ST.ai[c.page] || []).map(function (f) { return { label: f.label, t: f.t, x: Math.round(f.x), y: Math.round(f.y), w: Math.round(f.w), h: Math.round(f.h) }; }),
        localOnly: c.localOnly || []
      });
    });
    return out;
  }

  function save() {
    var name = (q('ovName') && q('ovName').value || '').trim() || ST.name;
    if (!name) { toast_('양식 이름을 적어 주세요'); if (q('ovName')) q('ovName').focus(); return; }
    if (!ST.fields.length) { toast_('필드를 하나 이상 놓아 주세요'); return; }
    var doc = docOf();
    var payload = { action: 'saveTemplate', sid: window.SID, id: ST.id || '', name: name, desc: ST.desc || '', doc: doc };
    if (ST.newFile && ST.newFile.b64) {
      payload.bgData = ST.newFile.b64; payload.bgName = ST.newFile.name; payload.bgMime = ST.newFile.mime;
    }
    payload.compare = comparePayload();
    if (!payload.compare) delete payload.compare;
    var btn = q('ovSave');
    if (btn) { btn.disabled = true; btn.textContent = '저장 중…'; }
    window.api(payload).then(function (r) {
      if (btn) { btn.disabled = false; btn.textContent = '저장'; }
      if (!r || !r.ok) { toast_('저장하지 못했습니다' + (r && r.error ? ' (' + r.error + ')' : '')); return; }
      ST.id = r.id; ST.name = name; ST.dirty = false;
      if (r.bgFileId) { ST.bg.fileId = r.bgFileId; ST.newFile = null; }
      if (r.doc && r.doc.bg) ST.bg.fileId = r.doc.bg.fileId || ST.bg.fileId;
      var d = q('ovDirty'); if (d) d.textContent = '저장됨';
      toast_('서식 양식을 저장했습니다');
    }).catch(function () {
      if (btn) { btn.disabled = false; btn.textContent = '저장'; }
      toast_('네트워크 오류');
    });
  }

  /* =============================================================
     수신자 화면
     ============================================================= */
  function getSource(ct) {
    var doc = ct && ct.template;
    if (!doc || !doc.bg) return Promise.reject(new Error('no_bg'));
    var key = sourceKey;   // unused
    return loadRef({ token: ct.token || (window.CT || {}).token });
  }

  function buildRecipient() {
    var A = window.app, ct = window.CT;
    var doc = ct && ct.template;
    var DUO = window.DUO, PREVIEW = !!window.PREVIEW;
    A.innerHTML = '';
    var top = ce_('<header class="top">' +
      '<div class="tinfo"><div class="t1">' + (DUO ? '<span style="color:var(--brand)">' + window.STEP + '/' + window.STEPN + '</span> ' : '') +
      esc_(window.docTitle ? window.docTitle() : (ct.type || '')) + '</div>' +
      '<div class="t2">' + esc_(ct.name || '') + (ct.start || ct.end ? ' · ' + esc_(ct.start) + '~' + esc_(ct.end) : '') + '</div></div>' +
      '<div class="zoom"><button data-z="1" class="on">맞춤</button><button data-z="1.5">확대</button><button data-z="2.1">크게</button></div>' +
      '</header>');
    A.appendChild(top);
    var wrap = ce_('<div class="docwrap" id="docwrap"><div class="pages ov-pages" id="pages"><div class="muted" style="padding:16px">서식을 불러오는 중입니다…</div></div></div>');
    A.appendChild(wrap);
    if (!PREVIEW) {
      A.appendChild(ce_('<div class="bottombar" id="bar"><div class="prog"><div class="pl" id="pl">필수 입력 항목 <span>(0/0)</span></div><div class="pips" id="pips"></div></div><button id="nextBtn">입력 시작</button></div>'));
    }
    getSource(ct).then(function (src) {
      var key = 'ct:' + (ct.token || '');
      var pgs = pagesOf(doc);
      return Promise.all(pgs.map(function (p) { return pageJpeg(src, p, 1400, key); })).then(function (urls) { return { urls: urls, pgs: pgs, src: src }; });
    }).then(function (o) {
      var host = wrap.querySelector('#pages');
      host.innerHTML = '';
      window.fieldEls = {};
      o.pgs.forEach(function (p, i) {
        var fr = ce_('<div class="ov-frame"><div class="ov-sheet"><img class="ov-bgimg" alt=""><div class="ov-ro-layer"></div></div></div>');
        fr.querySelector('img').src = o.urls[i];
        host.appendChild(fr);
        renderFields(fr.querySelector('.ov-sheet'), doc, ct, p, window.S, PREVIEW, fr);
      });
      layoutOv(A);
      if (window.bindUi && !PREVIEW) window.bindUi();
      if (window.updateBar) window.updateBar();
    }).catch(function () {
      var host = wrap.querySelector('#pages');
      if (host) host.innerHTML = '<div class="notice err">서식을 불러오지 못했습니다. 담당자에게 문의해 주세요.</div>';
    });
  }

  function renderFields(sheet, doc, ct, p, S, ro, frame) {
    var layer = sheet.querySelector('.ov-ro-layer');
    var list = (doc.fields || []).filter(function (f) { return f.p === p; });
    list = list.slice(0).sort(function (a, b) { return (a.t === 'auto' ? 0 : 1) - (b.t === 'auto' ? 0 : 1); });
    list.forEach(function (f) {
      var node;
      if (f.t === 'auto') {
        var v = window.CustomDoc ? CustomDoc.autoValue(f.var, ct) : '';
        node = ce_('<div class="ov-ro auto">' + esc_(v) + '</div>');
        node.style.fontSize = ((f.size || 10) * K).toFixed(1) + 'px';
        node.style.lineHeight = ((f.h || 16) * K) + 'px';
        node.title = v || f.var || '';
      } else if (f.t === 'text') {
        node = ce_('<div class="ov-ro text"></div>');
        var multi = (f.lines || 1) > 1;
        var inp = document.createElement(multi ? 'textarea' : 'input');
        if (!multi) inp.type = 'text';
        inp.value = (S.texts && S.texts[f.id]) || '';
        inp.placeholder = f.ph || '';
        inp.readOnly = !!ro;
        inp.style.fontSize = ((f.size || 10) * K).toFixed(1) + 'px';
        inp.style.height = ((f.h || 16) * K) + 'px';
        if (multi) { inp.rows = f.lines; }
        inp.addEventListener('input', function () {
          if (!window.S.texts) window.S.texts = {};
          window.S.texts[f.id] = inp.value;
          if (window.updateBar) window.updateBar();
        });
        node.appendChild(inp);
      } else if (f.t === 'check') {
        node = ce_('<div class="ov-ro chk" role="checkbox"><span class="bx"></span>' +
          '<svg viewBox="0 0 24 24" fill="none"><path d="M4.5 12.6 L9.6 18 L19.6 5.6" stroke="#0f5fa8" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg></div>');
        var on = !!(S.checks && S.checks[f.id]);
        node.classList.toggle('on', on);
        node.setAttribute('aria-checked', on ? 'true' : 'false');
        if (!ro) node.addEventListener('click', function () {
          window.S.checks[f.id] = !window.S.checks[f.id];
          node.classList.toggle('on', !!window.S.checks[f.id]);
          node.setAttribute('aria-checked', window.S.checks[f.id] ? 'true' : 'false');
          if (window.updateBar) window.updateBar();
        });
      } else {
        node = ce_('<div class="ov-ro sign" role="button" tabindex="0"><span class="bx"></span><span class="lb">' +
          esc_(f.label || '서명') + '</span><img alt="서명"></div>');
        var data = (S.signs && S.signs[f.id]) || '';
        if (data) { node.querySelector('img').src = data; node.classList.add('on'); }
        if (!ro) {
          node.addEventListener('click', function () { if (window.openSignPad) window.openSignPad(f); });
          node.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (window.openSignPad) window.openSignPad(f); } });
        }
      }
      node.style.left = (f.x * K) + 'px';
      node.style.top = (f.y * K) + 'px';
      node.style.width = Math.max(2, f.w * K) + 'px';
      node.style.height = Math.max(2, f.h * K) + 'px';
      node.setAttribute('data-f', f.id);
      layer.appendChild(node);
      if (window.fieldEls) window.fieldEls[f.id] = node;
      if (ro && node.parentNode) node.classList.add('ro');
    });
    sheet.parentNode.classList.toggle('ro', !!ro);
  }

  function layoutOv(root) {
    var scope = root || document;
    var box = (scope.querySelector && scope.querySelector('.ov-pages')) || (scope === document ? document.querySelector('#pages.ov-pages') : null);
    if (!box) return;
    var wrapEl = (scope.querySelector && scope.querySelector('#docwrap')) || (scope === document ? document.getElementById('docwrap') : null);
    var avail = Math.min((wrapEl ? wrapEl.clientWidth : window.innerWidth) - 20, 794);
    var zb = (root && root.querySelector ? root.querySelector('.zoom button.on') : null) || document.querySelector('.zoom button.on');
    var zoom = zb ? (parseFloat(zb.getAttribute('data-z')) || 1) : 1;
    var k = Math.max(0.26, Math.min(1, (avail / PAGE_PX) * zoom));
    box.querySelectorAll('.ov-frame').forEach(function (fr) {
      var sheet = fr.querySelector('.ov-sheet');
      if (!sheet) return;
      sheet.style.transformOrigin = 'top left';
      sheet.style.transform = 'scale(' + k + ')';
      fr.style.width = Math.round(PAGE_PX * k) + 'px';
      fr.style.height = Math.round(A4H * K * k) + 'px';
      fr.style.overflow = 'hidden';
    });
  }

  /* =============================================================
     최종 PDF — 원본 벡터 페이지 위에 입력·체크·서명 합성
     ============================================================= */
  function drawBg(out, op, src, pno, libDoc) {
    if (src.kind === 'pdf') {
      var pg = libDoc.getPage(pno - 1);
      var sz = pg.getSize();
      var s = Math.min(A4W / sz.width, A4H / sz.height);
      var w = sz.width * s, hh = sz.height * s;
      return out.embedPage(pg).then(function (emb) {
        op.drawPage(emb, { x: (A4W - w) / 2, y: (A4H - hh) / 2, width: w, height: hh });
      });
    }
    var p = (src.mime || '').indexOf('png') >= 0 || /\.png$/i.test(src.name || '')
      ? out.embedPng(src.bytes) : out.embedJpg(src.bytes);
    return p.then(function (emb) {
      var iw = (src.img && (src.img.naturalWidth || src.img.width)) || emb.width;
      var ih = (src.img && (src.img.naturalHeight || src.img.height)) || emb.height;
      var s = Math.min(A4W / iw, A4H / ih);
      var w = iw * s, hh = ih * s;
      op.drawImage(emb, { x: (A4W - w) / 2, y: (A4H - hh) / 2, width: w, height: hh });
    });
  }

  function textCanvas(f, text, multi) {
    var sc = 4, w = Math.max(6, Math.round(f.w * sc)), hh = Math.max(6, Math.round(f.h * sc));
    var cv = document.createElement('canvas'); cv.width = w; cv.height = hh;
    var cx = cv.getContext('2d');
    cx.clearRect(0, 0, w, hh);
    var size = Math.max(4, (f.size || 10) * sc);
    cx.fillStyle = '#111';
    cx.textBaseline = 'middle';
    cx.font = '500 ' + size + 'px ' + FONT;
    var maxW = w - size * 0.3;
    function fitOne(s) {
      var sz = size;
      cx.font = '500 ' + sz + 'px ' + FONT;
      while (cx.measureText(s).width > maxW && sz > size * 0.45) { sz -= 1; cx.font = '500 ' + sz + 'px ' + FONT; }
      return sz;
    }
    var lines = [];
    if (multi) {
      var per = Math.max(1, Math.floor(hh / (size * 1.28)));
      var chars = String(text).split('');
      var cur = '';
      for (var i = 0; i < chars.length; i++) {
        var t2 = cur + chars[i];
        if (cx.measureText(t2).width > maxW && cur) { lines.push(cur); cur = chars[i]; if (lines.length >= per) break; }
        else cur = t2;
      }
      if (lines.length < per && cur) lines.push(cur);
      if (lines.length > per) lines = lines.slice(0, per);
    } else {
      var sz2 = fitOne(String(text));
      lines = [String(text)];
      cx.font = '500 ' + sz2 + 'px ' + FONT;
    }
    var lh = size * 1.28, y = lines.length > 1 ? (hh - (lines.length - 1) * lh) / 2 : hh / 2;
    lines.forEach(function (ln) { cx.fillText(ln, size * 0.08, y); y += lh; });
    return cv;
  }

  function drawFields(out, op, doc, ct, S, p) {
    var chain = Promise.resolve();
    var list = (doc.fields || []).filter(function (f) { return f.p === p; });
    list.forEach(function (f) {
      if (f.t === 'auto') {
        var v = window.CustomDoc ? CustomDoc.autoValue(f.var, ct) : '';
        if (!v) return;
        chain = chain.then(function () {
          var cv = textCanvas(f, v, false);
          return out.embedPng(cv.toDataURL('image/png'));
        }).then(function (emb) { op.drawImage(emb, { x: f.x, y: A4H - f.y - f.h, width: f.w, height: f.h }); });
        return;
      }
      if (f.t === 'text') {
        var tv = String((S.texts || {})[f.id] || '');
        if (!tv) return;
        chain = chain.then(function () {
          var cv = textCanvas(f, tv, (f.lines || 1) > 1);
          return out.embedPng(cv.toDataURL('image/png'));
        }).then(function (emb) { op.drawImage(emb, { x: f.x, y: A4H - f.y - f.h, width: f.w, height: f.h }); });
        return;
      }
      if (f.t === 'check') {
        if (!(S.checks || {})[f.id]) return;
        chain = chain.then(function () {
          var m = Math.min(f.w, f.h) * 0.16;
          var x0 = f.x + m, y0 = A4H - f.y - f.h + m, x1 = f.x + f.w - m, y1 = A4H - f.y - m;
          var th = Math.max(0.8, Math.min(f.w, f.h) * 0.14);
          op.drawLine({ start: { x: x0, y: (y0 + y1) / 2 }, end: { x: (x0 + x1) / 2, y: y0 }, thickness: th, color: PDFLib.rgb(0.06, 0.37, 0.66) });
          op.drawLine({ start: { x: (x0 + x1) / 2, y: y0 }, end: { x: x1, y: y1 }, thickness: th, color: PDFLib.rgb(0.06, 0.37, 0.66) });
        });
        return;
      }
      /* sign */
      var data = String((S.signs || {})[f.id] || '');
      if (!data || data.indexOf('data:image/png;base64,') !== 0) return;
      chain = chain.then(function () {
        return out.embedPng(b64ToBytes(data.replace(/^data:image\/png;base64,/, '')));
      }).then(function (emb) {
        var ar = emb.width / emb.height;
        var w = f.w, hh = f.h;
        if (w / hh > ar) w = hh * ar; else hh = w / ar;
        op.drawImage(emb, { x: f.x + (f.w - w) / 2, y: A4H - f.y - f.h + (f.h - hh) / 2, width: w, height: hh });
      });
    });
    return chain;
  }

  function buildPdf() {
    var ct = window.CT, S = window.S || { checks: {}, signs: {}, texts: {} };
    var doc = ct && ct.template;
    if (!doc) return Promise.reject(new Error('no_template'));
    if (!window.PDFLib) return Promise.reject(new Error('pdf_lib_missing'));
    return getSource(ct).then(function (src) {
      var libJob = src.kind === 'pdf' ? PDFLib.PDFDocument.load(src.bytes.slice(0)) : Promise.resolve(null);
      return libJob.then(function (libDoc) {
        return PDFLib.PDFDocument.create().then(function (out) {
          var pgs = pagesOf(doc);
          var chain = Promise.resolve();
          pgs.forEach(function (p) {
            chain = chain.then(function () {
              var op = out.addPage([A4W, A4H]);
              return drawBg(out, op, src, p, libDoc).then(function () { return drawFields(out, op, doc, ct, S, p); });
            });
          });
          return chain.then(function () { return out.saveAsBase64(); });
        });
      });
    });
  }

  return {
    isOverlay: isOverlay,
    fields: fields,
    autoVars: autoVars,
    pages: pagesOf,
    rules: rules,
    loadRules: loadRules,
    openNew: openNew,
    openItem: openItem,
    buildRecipient: buildRecipient,
    layout: layoutOv,
    buildPdf: buildPdf,
    renderPreview: renderPreview,
    renderFields: renderFields,
    docOf: docOf,
    Snap: Snap
  };
})();
