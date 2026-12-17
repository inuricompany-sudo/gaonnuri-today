/**
 * Code.gs 패치안 — ④ 메시지 삭제(delete_message) + ⑤ 10분 무응답 판정(표시용)
 *                  + ⑥ 글 없는 호출 완료(ack)
 * 작성: 뮤즈 (2026-12-16) · 기준: 로컬 보관본 Code.gs v22 구조
 *       (라이브는 ver 24 — 편집기 현재본에 아래 삽입 지점만 적용할 것.
 *        파일 전체를 덮어쓰지 말 것. Apps Script 저장 장애 해소 후 탄야깐 적용·배포 대기)
 *
 * ※ 2026-12-16 이예찬 지시로 10분 무응답 시 자동 재멘션은 제외했다.
 *    overdue_check 액션, rooms/ping 폴링 훅(maybeAutoRemention_), 5분 시간
 *    트리거(installOverdueTrigger)는 넣지 않는다. 무응답 판정 결과는
 *    rooms 응답 필드로만 내려가 프론트 빨간 바탕 표시에 쓰인다.
 *
 * 적용 방법 (삽입 지점 3곳 + 파일 끝 덧붙이기 1곳)
 *  [1] handleWrite_ 안, `if (action === 'approve') {` 바로 앞에:
 *        if (action === 'delete_message') return handleDeleteMessage_(body);
 *        if (action === 'ack') return handleAck_(body);
 *  [2] enrichRooms_ 안, `var out = rooms.map(function (r) {` 바로 앞에:
 *        var overdueByRoom = computeOverdueByRoom_(srcMsgs);
 *      그리고 같은 함수 안 `copy.status_label = st.label;` 바로 뒤에:
 *        var ovInfo = overdueByRoom[r.id] || null;
 *        copy.overdue_since = ovInfo ? ovInfo.since : 0;
 *        copy.overdue_ais = ovInfo ? ovInfo.ais : [];
 *  [3] doGet 안, 쓰기 액션 목록에 'delete_message' 추가:
 *        action === 'notice' || action === 'delete_room' || action === 'delete_message' || ...
 *      (프론트 apiPost의 GET 폴백 경로에서도 삭제가 되게 하기 위함)
 *  [4] 아래 코드 전체를 Code.gs 파일 끝에 덧붙이기.
 *
 * 설계 메모
 *  - 무응답 판정: pending ping이 있는 (방, AI)마다
 *    silence_since = 호출 시각과 그 AI의 마지막 글 중 늦은 쪽.
 *    10분 넘게 조용하면 overdue. rooms 응답의 overdue_since/overdue_ais로
 *    내려가 프론트 빨간 바탕(#chat.overdue, 방 목록 배지)이 켜진다.
 *    자동 재멘션·재호출 메시지는 발행하지 않는다(위 제외 지시 참조).
 *  - 메시지 삭제: 본인 글만(author 일치), confirm 필수. messages 행과
 *    그 글을 가리키는 pings 행을 함께 지운다. 답장 인용 스냅샷은 남는다.
 *    Drive에 저장된 사진 파일 자체는 지우지 않는다(필요하면 별도 정리).
 *  - 글 없는 ack: 후속조치 없는 단순 확인 글을 올리지 않아도 호출을 비울 수
 *    있게 한다. {action:'ack', room_id, target, ack_ids:[...]} POST 전용.
 *    ack_ids가 비면 markPingsDone_가 방 전체를 완료 처리하므로 빈 목록은 거부한다.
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

/* ---------- ⑥ 글 없는 호출 완료(ack) ---------- */

function handleAck_(body) {
  var roomId = String((body && body.room_id) || '').trim();
  var target = String((body && (body.target || body.author)) || '').trim();
  var rawIds = (body && body.ack_ids) || [];
  if (!roomId) return json_({ ok: false, error: 'room_id_required' });
  if (!target) return json_({ ok: false, error: 'target_required' });
  if (!Array.isArray(rawIds)) return json_({ ok: false, error: 'ack_ids_must_be_array' });
  var ackIds = [];
  for (var i = 0; i < rawIds.length; i++) {
    var id = String(rawIds[i] || '').trim();
    if (id && ackIds.indexOf(id) < 0) ackIds.push(id);
  }
  if (!ackIds.length) return json_({ ok: false, error: 'ack_ids_required' });
  var acked = markPingsDone_(roomId, target, ackIds);
  cacheDrop_();
  return json_({ ok: true, room_id: roomId, target: target, acked: acked });
}

/* ---------- ⑤ 10분 무응답 판정 (표시용, 자동 재멘션 없음) ---------- */

var OVERDUE_MS = 10 * 60 * 1000;          // 무응답 판정 기준

/* pending ping + 최근 메시지로 방별 overdue 정보를 만든다.
 * 반환: { roomId: { ais:[], since:<가장 오래된 무응답 시작>,
 *                    targets:{ ai:{since, ping_id, ping_ids, summary} } } }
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
    if (!out[grp.room]) out[grp.room] = { ais: [], since: silence, targets: {} };
    var roomInfo = out[grp.room];
    roomInfo.ais.push(grp.ai);
    if (silence < roomInfo.since) roomInfo.since = silence;
    roomInfo.targets[grp.ai] = {
      since: silence, ping_id: grp.ping_id, ping_ids: grp.ping_ids, summary: grp.summary
    };
  }
  return out;
}
