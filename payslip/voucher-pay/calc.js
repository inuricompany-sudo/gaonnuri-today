/* 월별 관리사 바우처 급여 계산 엔진 (2026-12-17 확정 기준)
 * 1. 산모별 일당 = (2026바우처가격 해당 유형·기간 총 서비스가격 × 0.75) ÷ 기간(일)
 *    관리사 월급여 = Σ (산모별 일당 × 해당 월 근무일수)  — 산모별로 계산해 합산
 * 2. 2인 동시 투입(쌍둥이 등 B·C·D 유형): 산모 기준 일당 ÷ 2 를 각 관리사에게 적용
 *    예) B-통합-➁형 20일 5,696,000원 → 산모 일당 213,600원 → 각 106,800원/일
 *    주의: 유형 끝 숫자(➀➁➂)는 기간 구분이라 A통합2를 2인으로 나누지 않는다.
 *    (2026-11 실데이터 대조로 확정: A통합2까지 나누면 기준값보다 148만원 적게 나온다)
 * 3. 이월 소급 결제: 해당 월 0일, 다음 달에 잡힘 — 지금은 적용 보류, 구조만 반영
 *    (entry.deferred=true 인 건은 그 달 일수 0으로 처리하고 다음 달 후보로 표시)
 * 4. 지사: 관리현황 I열 논산 / 계룡 / 논산/계룡 필터
 * 5. 정합성 경고: ① 동일 관리사 중복 행 ② 2인 매칭인데 1인형 유형
 *                ③ 계약 기간 대비 근무표 마지막 날 누락
 * 6. 11월 검증 기준값: 25명 / 306일 / 33,328,800원 (BASELINE_2026_11)
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.VoucherPay = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var BASELINE_2026_11 = { caregivers: 25, days: 306, amount: 33328800 };

  function num(v) { var n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isNaN(n) ? 0 : n; }
  function str(v) { return String(v == null ? '' : v).trim(); }

  /* 유형 표기 정규화: 'B통합2' 'B-통합-➁형' 'B 통합 ②' → 'B통합2' */
  function normType(t) {
    return str(t).replace(/[➀①]/g, '1').replace(/[➁②]/g, '2').replace(/[➂③]/g, '3')
      .replace(/[\s\-_·]/g, '').replace(/형$/, '').toUpperCase();
  }
  /* 2인 동시 투입 유형인가: 쌍태 이상(B·C·D)으로 시작하는 유형.
   * 끝 숫자(1·2·3)는 단축·표준·연장 기간 구분이므로 A통합2는 1인이다. */
  function isTwoPersonType(t) { return /^[BCD]/.test(normType(t)); }
  function isOnePersonType(t) { return /1$/.test(normType(t)); }

  /* 가격표에서 유형·기간에 맞는 총 서비스가격 찾기.
   * prices: [{code, days:[단축,표준,연장], price:[...]}] (payslip API pTypes_ 모양)
   * 기간이 표의 기간과 정확히 같으면 그 칸, 아니면 가장 가까운 칸을 쓰고 matched=false */
  function findPrice(prices, type, periodDays) {
    var want = normType(type), pd = num(periodDays);
    for (var i = 0; i < (prices || []).length; i++) {
      var p = prices[i];
      if (normType(p.code) !== want) continue;
      var best = -1, bestDiff = Infinity;
      for (var k = 0; k < 3; k++) {
        if (!num(p.price && p.price[k])) continue;
        var diff = Math.abs(num(p.days && p.days[k]) - pd);
        if (diff < bestDiff) { bestDiff = diff; best = k; }
      }
      if (best < 0) return null;
      return { price: num(p.price[best]), days: num(p.days[best]) || pd, matched: bestDiff === 0, code: p.code };
    }
    return null;
  }

  /* 산모 1건 일당. entry: {type, periodDays, price?(직접 지정 시 우선), twoPerson?} */
  function dailyRate(entry, prices) {
    var period = num(entry.periodDays);
    var price = num(entry.price), matched = true, code = str(entry.type);
    if (!price) {
      var f = findPrice(prices, entry.type, period);
      if (!f) return { rate: 0, price: 0, matched: false, code: code, error: '가격표에서 유형을 찾지 못함: ' + code };
      price = f.price; matched = f.matched; code = f.code;
      if (!period) period = f.days;
    }
    if (!period) return { rate: 0, price: price, matched: false, code: code, error: '기간(일) 없음: ' + code };
    var motherRate = price * 0.75 / period;
    var two = entry.twoPerson != null ? !!entry.twoPerson : isTwoPersonType(entry.type);
    return { rate: two ? motherRate / 2 : motherRate, motherRate: motherRate, price: price,
             periodDays: period, twoPerson: two, matched: matched, code: code };
  }

  /* 입력 rows: [{caregiver, mother, type, periodDays, price?, branch, days,
   *              matchedCaregivers?(2인 매칭 관리사 수), contractEnd?, lastWorkDay?,
   *              deferred?(이월 소급 — 그 달 0일)}]
   * 같은 관리사+산모 중복 행은 날짜 합집합 대신 일수를 합치지 않고 경고 + 첫 행만 셈
   * (중복 행을 그대로 더하면 이중 지급이 되므로 보수적으로 처리하고 화면에 경고) */
  function compute(rows, prices, opts) {
    opts = opts || {};
    var branch = str(opts.branch); // '' 전체 | 논산 | 계룡 | 논산/계룡
    var warnings = [], byCare = {}, order = [], seenRow = {};
    var totalDays = 0, totalAmount = 0;
    (rows || []).forEach(function (r, idx) {
      var care = str(r.caregiver), mom = str(r.mother);
      if (!care || !mom) return;
      var br = str(r.branch);
      if (branch && br !== branch && !(branch !== '논산/계룡' && br === '논산/계룡')) return;
      var key = care + '|' + mom;
      if (seenRow[key]) {
        var prev = seenRow[key];
        var union = null;
        if (Array.isArray(prev.dates) && Array.isArray(r.dates)) {
          var set = {};
          prev.dates.concat(r.dates).forEach(function (d) { set[String(d)] = 1; });
          union = Object.keys(set).sort();
          prev.dates = union;
          if (!prev.deferred) {
            var delta = union.length - prev.countedDays;
            if (delta > 0) {
              var addAmt = Math.round(prev.rate * delta);
              prev.entry.days += delta; prev.entry.amount += addAmt;
              prev.careObj.days += delta; prev.careObj.amount += addAmt;
              totalDays += delta; totalAmount += addAmt; prev.countedDays = union.length;
            }
          }
        }
        warnings.push({ kind: 'duplicate', caregiver: care, mother: mom,
          message: '동일 관리사 중복 행: ' + care + ' · ' + mom + ' (행 ' + (idx + 1) + ') — ' +
            (union ? '날짜 합집합 ' + union.length + '일로 계산했습니다' : '첫 행만 계산했습니다') });
        return;
      }
      var matched = num(r.matchedCaregivers);
      if (matched >= 2 && isOnePersonType(r.type)) {
        warnings.push({ kind: 'type_mismatch', caregiver: care, mother: mom,
          message: '2인 매칭인데 1인형 유형: ' + mom + ' (' + str(r.type) + ') — 유형 오기 확인 필요' });
      }
      var monthEnd = str(r.month || opts.month) ? str(r.month || opts.month) + '-31' : '';
      if (r.contractEnd && r.lastWorkDay && str(r.lastWorkDay) < str(r.contractEnd) &&
          (!monthEnd || str(r.contractEnd) <= monthEnd)) {
        warnings.push({ kind: 'missing_last_day', caregiver: care, mother: mom,
          message: '근무표 마지막 날 누락 의심: ' + mom + ' 계약 종료 ' + str(r.contractEnd) +
                   ' / 근무표 마지막 ' + str(r.lastWorkDay) });
      }
      var d = dailyRate(r, prices);
      if (d.error) warnings.push({ kind: 'price', caregiver: care, mother: mom, message: d.error + ' (' + mom + ')' });
      else if (!d.matched) warnings.push({ kind: 'price_period', caregiver: care, mother: mom,
        message: '기간이 가격표와 다름: ' + mom + ' ' + str(r.type) + ' ' + num(r.periodDays) + '일 → 가격표 ' + d.periodDays + '일 기준 적용' });
      var days = r.deferred ? 0 : num(r.days);
      var amount = Math.round(d.rate * days);
      if (!byCare[care]) { byCare[care] = { caregiver: care, days: 0, amount: 0, entries: [] }; order.push(care); }
      byCare[care].days += days;
      byCare[care].amount += amount;
      byCare[care].entries.push({ mother: mom, type: str(r.type), branch: br, days: days,
        deferred: !!r.deferred, rate: Math.round(d.rate), twoPerson: !!d.twoPerson, amount: amount });
      totalDays += days; totalAmount += amount;
      seenRow[key] = { dates: Array.isArray(r.dates) ? r.dates.slice() : null,
        countedDays: days, rate: d.rate, deferred: !!r.deferred,
        entry: byCare[care].entries[byCare[care].entries.length - 1], careObj: byCare[care] };
    });
    var list = order.map(function (c) { return byCare[c]; })
      .filter(function (c) { return c.days > 0 || c.amount > 0; })
      .sort(function (a, b) { return a.caregiver < b.caregiver ? -1 : 1; }); // 가나다순
    return { caregivers: list, caregiverCount: list.length, totalDays: totalDays,
             totalAmount: totalAmount, warnings: warnings };
  }


  /* 탄야깐 voucherPay 응답({schedule, management, prices, month}) → compute 입력 rows.
   * schedule: [{caregiver, mothers:{산모:{days,dates}}, lastWorkDay}] (중복 행 그대로)
   * management: [{mother, voucher(I열 지사), type, days, caregivers, startDate, endDate}]
   * 같은 산모 사례가 여럿이면 해당 월과 겹치는 사례를 우선한다. */
  function adaptVoucherPay(data) {
    data = data || {};
    if (Array.isArray(data.rows)) return { rows: data.rows, prices: data.prices || [] };
    var month = str(data.month);
    var byMother = {};
    (data.management || []).forEach(function (m) {
      var name = str(m.mother); if (!name) return;
      (byMother[name] = byMother[name] || []).push(m);
    });
    function pick(name, care) {
      var list = byMother[name] || [];
      if (!list.length) {
        /* 근무표 짧은 이름(뚜옛)과 관리현황 전체 이름(응우옌티뚜옛) 대조 */
        Object.keys(byMother).forEach(function (full) {
          if (full.length > name.length && full.slice(-name.length) === name) list = list.concat(byMother[full]);
        });
      }
      var best = null, bs = -1;
      list.forEach(function (m) {
        var score = 0, from = month ? month + '-01' : '', to = month ? month + '-31' : '';
        if (month && (!m.endDate || str(m.endDate) >= from) && (!m.startDate || str(m.startDate) <= to)) score += 4;
        if (str(m.type)) score += 1;
        if (care && Array.isArray(m.caregivers) && m.caregivers.indexOf(care) >= 0) score += 2;
        if (score > bs) { bs = score; best = m; }
      });
      return best;
    }
    function normDate(d) {
      var s = str(d);
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
      var n = num(s);
      if (month && n >= 1 && n <= 31) return month + '-' + ('0' + n).slice(-2);
      return s;
    }
    var rows = [];
    (data.schedule || []).forEach(function (s) {
      var care = str(s.caregiver); if (!care) return;
      var mothers = s.mothers || {};
      Object.keys(mothers).forEach(function (mom) {
        var info = mothers[mom] || {};
        var dates = Array.isArray(info.dates) && info.dates.length ? info.dates.map(normDate).filter(Boolean) : null;
        var mg = pick(mom, care) || {};
        var branch = /논산|계룡/.test(str(mg.voucher)) ? str(mg.voucher)
          : (/논산|계룡/.test(str(mg.region)) ? str(mg.region)
          : (/논산|계룡/.test(str(s.region)) ? str(s.region) : str(mg.voucher || mg.region || s.region)));
        var last = dates && dates.length ? dates.slice().sort()[dates.length - 1] : normDate(s.lastWorkDay);
        rows.push({ caregiver: care, mother: mom, type: str(mg.type),
          periodDays: num(mg.days), branch: branch,
          days: dates ? dates.length : num(info.days), dates: dates,
          matchedCaregivers: Array.isArray(mg.caregivers) ? mg.caregivers.length : 0,
          twoPerson: isTwoPersonType(mg.type) &&
            (!Array.isArray(mg.caregivers) || mg.caregivers.length >= 2),
          month: month, contractEnd: str(mg.endDate), lastWorkDay: last });
      });
    });
    return { rows: rows, prices: data.prices || [] };
  }

  function checkBaseline(result, baseline) {
    var b = baseline || BASELINE_2026_11;
    return { ok: result.caregiverCount === b.caregivers && result.totalDays === b.days && result.totalAmount === b.amount,
             expected: b,
             actual: { caregivers: result.caregiverCount, days: result.totalDays, amount: result.totalAmount } };
  }

  return { BASELINE_2026_11: BASELINE_2026_11, normType: normType, isTwoPersonType: isTwoPersonType,
           findPrice: findPrice, dailyRate: dailyRate, compute: compute, adaptVoucherPay: adaptVoucherPay, checkBaseline: checkBaseline };
});
