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