/* ==========================================================================
   v2.2.4 (2026-12-11) 이름 자료(people) 로딩 속도 — 아래 정의가 위의 같은 이름 함수를 덮어씁니다.
   1) tz_()     : 날짜 칸마다 시트를 다시 열던 것(people 한 번에 1,000번 넘음)을 실행 1회로.
   2) people_() : CacheService 값 하나는 100KB까지만 저장되어 200KB 응답이 한 번도 캐시되지 않던 것을
                  gzip+분할 저장으로 고쳤습니다. 두 번째 호출부터 1~2초, refresh:true 로 즉시 갱신.
   ========================================================================== */
VER = '2.2.4';

var TZ_MEMO = '';
function tz_() {
  if (TZ_MEMO) return TZ_MEMO;
  try { TZ_MEMO = ss_().getSpreadsheetTimeZone() || TZ; } catch (e) { TZ_MEMO = TZ; }
  return TZ_MEMO;
}

/* JSON 을 gzip+base64 로 줄여(약 200KB -> 45KB) 저장하고, 그래도 90KB를 넘으면 90KB씩 나눠 저장합니다. */
function cachePut_(key, obj, sec) {
  var c = CacheService.getScriptCache(), raw = JSON.stringify(obj), enc = '';
  try { enc = 'gz:' + Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(raw, 'application/json')).getBytes()); } catch (e) { enc = ''; }
  if (!enc) enc = raw;
  try {
    if (enc.length <= 90000) { c.remove(key + '_n'); c.put(key, enc, sec); return true; }
    var n = Math.ceil(enc.length / 90000), map = {};
    for (var i = 0; i < n; i++) map[key + '_' + i] = enc.substr(i * 90000, 90000);
    map[key + '_n'] = String(n);
    c.putAll(map, sec);
    c.remove(key);
    return true;
  } catch (e2) { return false; }
}

function cacheGet_(key) {
  var c = CacheService.getScriptCache(), enc = '';
  try {
    var head0 = c.get(key);
    if (head0) enc = head0;
    else {
      var n = Number(c.get(key + '_n') || 0);
      if (!n) return null;
      var keys = [];
      for (var i = 0; i < n; i++) keys.push(key + '_' + i);
      var got = c.getAll(keys);
      for (var j = 0; j < n; j++) { var part = got[key + '_' + j]; if (!part) return null; enc += part; }
    }
    if (enc.indexOf('gz:') === 0) enc = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(enc.slice(3)))).getDataAsString();
    return JSON.parse(enc);
  } catch (e) { return null; }
}

function people_(refresh) {
  var tStart = Date.now();
  if (!refresh) {
    var hit = cacheGet_('ps_people');
    if (hit) { hit.cache = 'hit'; hit.ms = Date.now() - tStart; return hit; }
  }
  var mothers = [], mgmt = {}, book = {}, workers = pWorkers_();
  var wnames = [], wphone = {};
  for (var wi = 0; wi < workers.length; wi++) {
    var w = workers[wi];
    if (w && w.n) { wnames.push(w.n); wphone[w.n] = w.ph || ''; }
  }
  pMothers_(mothers); pMgmt_(mgmt); pBook_(book);
  var sales = pSales_();

  var by = {}, order = [];
  function key(n, j, ph) {
    var jj = onlyNum_(j);
    return n + '|' + (jj || ('t' + onlyNum_(ph)));
  }
  function seed(n, j, ph) {
    var k = key(n, j, ph);
    if (!by[k]) {
      by[k] = { n: n, j: str_(j), ph: '', ad: '', rg: '', due: '', b: '', st: '',
        start: '', end: '', days: '', worker: '', voucher: '', total: '', add: '', periods: [] };
      order.push(k);
    }
    return by[k];
  }
  var i, k;
  for (i = 0; i < mothers.length; i++) {
    var m = mothers[i], r0 = seed(m.n, m.j, m.ph);
    if (!onlyNum_(r0.j) && onlyNum_(m.j)) r0.j = m.j;
    if (!r0.ph && m.ph) r0.ph = m.ph;
    if (!r0.ad && m.ad) r0.ad = m.ad;
    if (!r0.rg && m.rg) r0.rg = m.rg;
    if (!r0.due && m.due) r0.due = m.due;
    if (!r0.st && m.st) r0.st = m.st;
  }
  /* 같은 이름·같은 연락처인데 주민번호만 빠진 줄은 한 사람으로 합칩니다 */
  var jmap = {};
  for (k = 0; k < order.length; k++) {
    var a0 = by[order[k]];
    if (onlyNum_(a0.j) && onlyNum_(a0.ph)) jmap[a0.n + '|' + onlyNum_(a0.ph)] = a0;
  }
  for (k = 0; k < order.length; k++) {
    var b0 = by[order[k]];
    if (onlyNum_(b0.j)) continue;
    var t0 = jmap[b0.n + '|' + onlyNum_(b0.ph)];
    if (!t0 || t0 === b0) continue;
    mergeRec_(t0, b0); b0.gone = 1;
  }
  /* 예약현황: 같은 이름·같은 주민번호 줄에 채우고, 없으면 주민번호가 있는 줄 → 새 줄 */
  for (var nm in book) {
    var list = book[nm].slice().sort(function (a, b) { return String(b.start || '').localeCompare(String(a.start || '')); });
    var L = list[0], tgt = null, tgtJ = null, first = null;
    for (k = 0; k < order.length; k++) {
      var rr = by[order[k]];
      if (rr.gone || rr.n !== nm) continue;
      if (!first) first = rr;
      if (L.jumin && onlyNum_(rr.j) === onlyNum_(L.jumin)) { tgt = rr; break; }
      if (!tgtJ && onlyNum_(rr.j)) tgtJ = rr;
    }
    var r1 = tgt || tgtJ || first || seed(nm, L.jumin, L.phone);
    if (!r1.ph && L.phone) r1.ph = L.phone;
    if (!r1.ad && L.address) r1.ad = L.address;
    if (!r1.rg && L.region) r1.rg = L.region;
    if (L.jumin && !onlyNum_(r1.j)) r1.j = L.jumin;
    if (L.start) { r1.start = L.start; r1.end = L.end || ''; r1.days = L.days || ''; r1.worker = L.worker || ''; }
    if (!r1.st && L.st) r1.st = L.st;
  }
  /* 관리현황: 진행중 우선·최근 시작일 순 — 기간마다 그 기간 매출(총액·부가)을 붙입니다 */
  for (k = 0; k < order.length; k++) {
    var r2 = by[order[k]];
    if (r2.gone) continue;
    var rows = (mgmt[r2.n] || []).slice();
    if (!rows.length) continue;
    rows.sort(function (a, b) {
      var sa = a.st === '진행중' ? 2 : (a.st === '대기' ? 1 : 0), sb = b.st === '진행중' ? 2 : (b.st === '대기' ? 1 : 0);
      if (sa !== sb) return sb - sa;
      return String(b.start || '').localeCompare(String(a.start || ''));
    });
    var best = rows[0];
    r2.periods = rows.slice(0, 6);
    for (var pi = 0; pi < r2.periods.length; pi++) {
      var sr1 = salesFor_(sales[r2.n], r2.periods[pi].start);
      r2.periods[pi].tot = sr1 && sr1.total ? sr1.total : '';
      r2.periods[pi].add = sr1 && sr1.add ? sr1.add : '';
    }
    if (!r2.start && best.start) { r2.start = best.start; r2.end = best.end || ''; }
    if (!r2.worker && best.worker) r2.worker = best.worker;
    if (!r2.voucher && best.voucher) r2.voucher = best.voucher;
    if (!r2.days && best.days) r2.days = best.days;
    if (!r2.rg && best.region) r2.rg = best.region;
    if (!r2.st && best.st) r2.st = best.st;
    var sr0 = salesFor_(sales[r2.n], best.start);
    if (sr0) { if (sr0.total) r2.total = String(sr0.total); if (sr0.add) r2.add = String(sr0.add); }
  }
  var out = [];
  for (k = 0; k < order.length; k++) {
    var o = by[order[k]];
    if (o.gone || !o.n) continue;
    if (!o.b) o.b = birthOf_(o.j);
    o.j = str_(o.j);
    o.days = String(o.days || '').replace(/[^0-9]/g, '');
    o.ph = firstPhone_(o.ph);
    o.wn = workerNames_(o.worker, wnames);
    o.wp = [];
    for (var q = 0; q < o.wn.length; q++) {
      var ph0 = wphone[o.wn[q]] || '';
      if (!ph0) {
        var same = [];
        for (var q2 = 0; q2 < wnames.length; q2++) if (wnames[q2].indexOf(o.wn[q]) === 0) same.push(wnames[q2]);
        ph0 = same.length === 1 ? (wphone[same[0]] || '') : '';
      }
      o.wp.push(ph0);
    }
    o.w1 = o.wn[0] || ''; o.w2 = o.wn[1] || '';
    delete o.gone;
    out.push(o);
  }
  out.sort(function (a, b) { return a.n.localeCompare(b.n, 'ko'); });
  var res = { ok: true, at: now_(), count: out.length, mothers: out, workers: workers, types: pTypes_(), holidays: holidays_() };
  res.buildMs = Date.now() - tStart;
  cachePut_('ps_people', res, 300);
  res.cache = 'build';
  res.ms = Date.now() - tStart;
  return res;
}
