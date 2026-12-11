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