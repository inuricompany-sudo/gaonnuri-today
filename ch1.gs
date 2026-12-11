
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