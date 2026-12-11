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