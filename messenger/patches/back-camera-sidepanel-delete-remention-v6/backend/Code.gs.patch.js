/**
 * Code.gs 패치안 — ④ 메시지 삭제(delete_message) + ⑤ 10분 무응답 자동 재멘션
 * 작성: 뮤즈 (2026-12-16) · 기준: 로컬 보관본 Code.gs v22 구조
 *       (라이브는 ver 24 — 편집기 현재본에 아래 삽입 지점만 적용할 것.
 *        파일 전체를 덮어쓰지 말 것. Apps Script 저장 장애 해소 후 탄야깐 적용·배포 대기)
 *
 * 적용 방법 (삽입 지점 4곳 + 파일 끝 덧붙이기 1곳)
 *  [1] handleWrite_ 안, `if (action === 'approve') {` 바로 앞에:
 *        if (action === 'delete_message') return handleDeleteMessage_(body);
 *        if (action === 'overdue_check') return json_(checkOverdueAndRemention_());
 *  [2] enrichRooms_ 안, `var out = rooms.map(function (r) {` 바로 앞에:
 *        var overdueByRoom = computeOverdueByRoom_(srcMsgs);
 *      그리고 같은 함수 안 `copy.status_label = st.label;` 바로 뒤에:
 *        var ovInfo = overdueByRoom[r.id] || null;
 *        copy.overdue_since = ovInfo ? ovInfo.since : 0;
 *        copy.overdue_ais = ovInfo ? ovInfo.ais : [];
 *        copy.remention_count = ovInfo ? ovInfo.remention_count : 0;
 *  [3] doGet 안, 쓰기 액션 목록에 'delete_message' 추가:
 *        action === 'notice' || action === 'delete_room' || action === 'delete_message' || ...
 *      (프론트 apiPost의 GET 폴백 경로에서도 삭제가 되게 하기 위함)
 *  [4] doGet 안, rooms 분기와 ping 분기 첫 줄에 각각:
 *        maybeAutoRemention_();
 *      (60초 스로틀 + 락으로 보호됨. 폴링이 도는 동안 자동으로 재호출이 발행된다)
 *  [5] 아래 코드 전체를 Code.gs 파일 끝에 덧붙이기.
 *      배포 후 편집기에서 installOverdueTrigger()를 1회 실행하면
 *      5분 간격 시간 트리거도 함께 걸린다(아무도 화면을 안 봐도 재호출됨).
 *
 * 설계 메모
 *  - 무응답 판정: pending ping이 있는 (방, AI)마다
 *    silence_since = 호출 시각과 그 AI의 마지막 글 중 늦은 쪽.
 *    10분 넘게 조용하면 overdue. rooms 응답의 overdue_since/overdue_ais로
 *    내려가 프론트 빨간 바탕(#chat.overdue, 방 목록 배지)이 켜진다.
 *  - 자동 재멘션: overdue인 (방, AI)에 10분 간격으로 `[자동 재호출] @AI …`
 *    메시지를 올리고 새 ping을 발행한다. 같은 호출 건당 최대 12회(약 2시간)까지만
 *    — 무한 스팸 방지. 횟수·마지막 시각은 Script Properties에 보관하고,
 *    원래 호출이 ack되면 상태 키를 정리한다.
 *  - 메시지 삭제: 본인 글만(author 일치), confirm 필수. messages 행과
 *    그 글을 가리키는 pings 행을 함께 지운다. 답장 인용 스냅샷은 남는다.
 *    Drive에 저장된 사진 파일 자체는 지우지 않는다(필요하면 별도 정리).
 */

/* ---------- ④ 메시지 삭제 ---------- */

function handleDeleteMessage_(body) {
  var mid = String((body && body.message_id) || '').trim();
  var author = String((body && body.author) || '').trim();
  if (!mid) return json_({ ok: false, error: 'message_id_required' });
  if (!author) return json_({ ok: false, error: 'author_required' });
  if (!(body.confirm === true || String(body.confirm) === 'true')) {
    return json_({ ok: false, error: 'confirm_required' });
  }
  /* 최근 행에서 먼저 찾고, 없으면 전체에서 찾는다(오래된 글도 삭제 가능) */
  var src = readObjectsTail_('messages', MSG_TAIL_ROWS);
  var orig = null, i;
  for (i = src.length - 1; i >= 0; i--) {
    if (String(src[i].id) === mid) { orig = src[i]; break; }
  }
  if (!orig) {
    var all = readObjects_('messages');
    for (i = all.length - 1; i >= 0; i--) {
      if (String(all[i].id) === mid) { orig = all[i]; break; }
    }
  }
  if (!orig) return json_({ ok: false, error: 'message_not_found:' + mid });
  if (String(orig.author) !== author) return json_({ ok: false, error: 'not_author' });
  var roomId = String((body && body.room_id) || '').trim();
  if (roomId && String(orig.room_id) !== roomId) {
    return json_({ ok: false, error: 'message_wrong_room' });
  }
  var delMsgs = deleteRowsWhere_('messages', function (o) { return String(o.id) === mid; });
  var delPings = deleteRowsWhere_('pings', function (o) { return String(o.message_id) === mid; });
  return json_({
    ok: true, message_id: mid, room_id: String(orig.room_id),
    deleted: { messages: delMsgs, pings: delPings }
  });
}

/* ---------- ⑤ 10분 무응답 판정 + 자동 재멘션 ---------- */

var OVERDUE_MS = 10 * 60 * 1000;          // 무응답 판정 기준
var REMENTION_INTERVAL_MS = 10 * 60 * 1000; // 재호출 간격
var REMENTION_MAX = 12;                   // 호출 건당 최대 재호출 횟수(약 2시간)
var REMENTION_AUTHOR = '자동재호출';

/* pending ping + 최근 메시지로 방별 overdue 정보를 만든다.
 * 반환: { roomId: { ais:[], since:<가장 오래된 무응답 시작>,
 *                    targets:{ ai:{since, ping_id, ping_ids, summary} },
 *                    remention_count:<대상 중 최대 재호출 횟수> } }
 * srcMsgs/now/pend를 넘기면 그 값으로 계산한다(테스트용). */
function computeOverdueByRoom_(srcMsgs, now, pend) {
  var nowMs = num_(now) || Date.now();
  var msgs = srcMsgs || readObjectsTail_('messages', MSG_TAIL_ROWS);
  var pings = pend || allPendingPings_();

  var lastByRoomAuthor = {};
  for (var i = 0; i < msgs.length; i++) {
    var m = msgs[i];
    var key = String(m.room_id) + '|' + String(m.author);
    var ts = num_(m.ts);
    if (!lastByRoomAuthor[key] || ts > lastByRoomAuthor[key]) lastByRoomAuthor[key] = ts;
  }

  var groups = {}; // room|ai -> {room, ai, oldest, latest, ping_ids, summary}
  for (var j = 0; j < pings.length; j++) {
    var p = pings[j];
    var gk = String(p.room_id) + '|' + String(p.target_ai);
    var created = num_(p.created_at);
    if (!groups[gk]) {
      groups[gk] = {
        room: String(p.room_id), ai: String(p.target_ai),
        oldest: created, latest: created, ping_id: String(p.id),
        ping_ids: [String(p.id)], summary: String(p.summary || '')
      };
    } else {
      var g = groups[gk];
      if (created < g.oldest) { g.oldest = created; g.ping_id = String(p.id); g.summary = String(p.summary || ''); }
      if (created > g.latest) g.latest = created;
      g.ping_ids.push(String(p.id));
    }
  }

  var out = {};
  for (var k in groups) {
    if (!Object.prototype.hasOwnProperty.call(groups, k)) continue;
    var grp = groups[k];
    var last = lastByRoomAuthor[grp.room + '|' + grp.ai] || 0;
    /* 응답이 있었으면 그 뒤부터, 없으면 첫 호출부터 조용한 것으로 본다.
       응답 뒤 새 호출이 왔으면 새 호출 시각부터 다시 센다. */
    var silence = (last > grp.oldest) ? Math.max(grp.latest, last) : grp.oldest;
    if (nowMs - silence < OVERDUE_MS) continue;
    if (!out[grp.room]) out[grp.room] = { ais: [], since: silence, targets: {}, remention_count: 0 };
    var roomInfo = out[grp.room];
    roomInfo.ais.push(grp.ai);
    if (silence < roomInfo.since) roomInfo.since = silence;
    roomInfo.targets[grp.ai] = {
      since: silence, ping_id: grp.ping_id, ping_ids: grp.ping_ids, summary: grp.summary
    };
    var st = rementionState_(grp.room, grp.ai, grp.ping_id);
    if (st.count > roomInfo.remention_count) roomInfo.remention_count = st.count;
  }
  return out;
}

function rementionKey_(roomId, ai, pingId) {
  return 'remention:' + roomId + ':' + ai + ':' + pingId;
}

function rementionState_(roomId, ai, pingId) {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty(rementionKey_(roomId, ai, pingId));
    if (raw) {
      var o = JSON.parse(raw);
      return { count: num_(o.count), last: num_(o.last) };
    }
  } catch (e) {}
  return { count: 0, last: 0 };
}

function saveRementionState_(roomId, ai, pingId, state) {
  try {
    PropertiesService.getScriptProperties().setProperty(
      rementionKey_(roomId, ai, pingId),
      JSON.stringify({ count: state.count, last: state.last }));
  } catch (e) {}
}

/* ack돼 사라진 호출의 재호출 상태 키 정리 */
function pruneRementionStates_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var all = props.getProperties();
    var pend = allPendingPings_();
    var alive = {};
    for (var i = 0; i < pend.length; i++) alive[String(pend[i].id)] = true;
    for (var k in all) {
      if (k.indexOf('remention:') !== 0) continue;
      var pingId = k.split(':').pop();
      if (!alive[pingId]) props.deleteProperty(k);
    }
  } catch (e) {}
}

/* overdue인 (방, AI)에 일정 간격으로 @멘션 재호출 메시지를 올리고 새 ping을 발행.
 * 시간 트리거(5분)와 rooms/ping 폴링(maybeAutoRemention_ 경유) 양쪽에서 불린다. */
function checkOverdueAndRemention_(now) {
  var nowMs = num_(now) || Date.now();
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    locked = lock.tryLock(5000);
    if (!locked) return { ok: true, skipped: 'locked', rementioned: [] };
    var overdue = computeOverdueByRoom_(null, nowMs);
    var rementioned = [];
    var roomIds = Object.keys(overdue);
    for (var r = 0; r < roomIds.length && rementioned.length < 5; r++) {
      var roomId = roomIds[r];
      var info = overdue[roomId];
      for (var a = 0; a < info.ais.length && rementioned.length < 5; a++) {
        var ai = info.ais[a];
        var target = info.targets[ai];
        var state = rementionState_(roomId, ai, target.ping_id);
        if (state.count >= REMENTION_MAX) continue;
        if (state.last && nowMs - state.last < REMENTION_INTERVAL_MS) continue;
        var mins = Math.floor((nowMs - target.since) / 60000);
        var text = '[자동 재호출] @' + ai + ' 호출 후 ' + mins + '분째 응답이 없습니다. ' +
          '진행 상황을 알려 주세요. (자동 재호출 ' + (state.count + 1) + '회차)';
        var msg = {
          id: uid_('m'), room_id: roomId, author: REMENTION_AUTHOR, author_is_ai: true,
          text: text, summary: text,
          detail: text + '\n원래 호출: ' + String(target.summary || '').slice(0, 300),
          needs_approval: false, approved: false, ts: nowMs,
          image_url: '', image_name: '', image_urls: '',
          reply_to_id: '', reply_to_author: '', reply_to_text: ''
        };
        appendMany_('messages', [msg]);
        addPings_(msg, [ai]);
        saveRementionState_(roomId, ai, target.ping_id, { count: state.count + 1, last: nowMs });
        rementioned.push({ room_id: roomId, ai: ai, count: state.count + 1, silence_min: mins });
      }
    }
    pruneRementionStates_();
    if (rementioned.length) cacheDrop_();
    return { ok: true, overdue_rooms: roomIds, rementioned: rementioned, server_ts: nowMs };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err), rementioned: [] };
  } finally {
    if (locked) { try { lock.releaseLock(); } catch (e2) {} }
  }
}

/* rooms/ping 폴링에 얹는 기회적 실행 — 60초에 한 번만 실제로 검사한다.
 * 실패해도 원래 응답을 막지 않는다. */
function maybeAutoRemention_() {
  try {
    var c = CacheService.getScriptCache();
    if (c.get('overdue:lastcheck')) return;
    c.put('overdue:lastcheck', String(Date.now()), 60);
    checkOverdueAndRemention_();
    /* 재호출이 나가면 cacheDrop_으로 스로틀 키까지 지워지므로 다시 건다 */
    try { CacheService.getScriptCache().put('overdue:lastcheck', String(Date.now()), 60); } catch (e3) {}
  } catch (e) {}
}

/* 배포 후 편집기에서 1회 실행: 5분 간격 시간 트리거 설치(기존 것은 교체) */
function installOverdueTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'checkOverdueAndRemention_') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('checkOverdueAndRemention_').timeBased().everyMinutes(5).create();
  return { ok: true, trigger: 'checkOverdueAndRemention_ every 5 minutes' };
}
