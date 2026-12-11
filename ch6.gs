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
