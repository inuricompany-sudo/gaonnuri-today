/**
 * AI 메신저 공용 백엔드 — Google Sheets + Apps Script 웹앱
 * 시트: AI_메신저_DB  (rooms / messages / pings)
 *
 * GET  ?action=rooms
 * GET  ?action=messages&room=<room_id>&since=<epoch_ms>
 * GET  ?action=ping&target=<AI 이름>
 * GET  ?action=health
 * POST (text/plain JSON)
 *   {action:"add_room", name, primary_ai}
 *   {action:"send", room_id, author, author_is_ai, text, summary, detail}
 *   {action:"reply", room_id, target, author, summary, detail, ack_ids:[]}
 *   {action:"approve", message_id, approver}
 *
 * ping 규칙
 *   - general(전체 소통방)의 사람 글: 명시적 @멘션이 없어도 네 AI 전원에게 ping
 *   - 그 밖의 방 사람 글: 명시적 @멘션, 없으면 방 primary_ai
 *   - AI 글: 명시적 @멘션이 있을 때만 (무한 핑퐁 방지)
 */
var SHEET_ID = '1di3L5xSwHOftnNlTaPGD5wPDXx9b-sn6vj9ClqvgR0o';
var AIS = ['뮤즈', '홍대리', '최선임', '탄야깐'];
var GENERAL_ROOM = 'general';
var RISKY = ['삭제', '발송', '결제', '전송', 'delete', 'pay', 'send', 'submit'];
var HDR = {
  rooms: ['id', 'name', 'primary_ai', 'created_at'],
  messages: ['id', 'room_id', 'author', 'author_is_ai', 'text', 'summary', 'detail', 'needs_approval', 'approved', 'ts'],
  pings: ['id', 'room_id', 'target_ai', 'message_id', 'author', 'summary', 'status', 'created_at', 'done_at']
};
var _sheets = {};

function ss_() { return SpreadsheetApp.openById(SHEET_ID); }

function sheet_(name) {
  if (_sheets[name]) return _sheets[name];
  var ss = ss_();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(HDR[name]);
    sh.setFrozenRows(1);
  } else if (sh.getLastRow() === 0) {
    sh.appendRow(HDR[name]);
    sh.setFrozenRows(1);
  }
  _sheets[name] = sh;
  return sh;
}

function readObjects_(name) {
  var sh = sheet_(name);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var hdr = HDR[name];
  var vals = sh.getRange(2, 1, last - 1, hdr.length).getValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    var row = vals[i], obj = {}, empty = true;
    for (var j = 0; j < hdr.length; j++) {
      obj[hdr[j]] = row[j];
      if (row[j] !== '' && row[j] !== null) empty = false;
    }
    if (!empty) out.push(obj);
  }
  return out;
}

function append_(name, obj) {
  var hdr = HDR[name];
  var vals = hdr.map(function (k) { return obj[k] === undefined || obj[k] === null ? '' : obj[k]; });
  sheet_(name).appendRow(vals);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function num_(v) { var n = Number(v); return isNaN(n) ? 0 : n; }
function bool_(v) { return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1'; }
function uid_(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

function cacheGet_(key) {
  try {
    var hit = CacheService.getScriptCache().get(key);
    return hit ? JSON.parse(hit) : null;
  } catch (e) { return null; }
}
function cachePut_(key, val, sec) {
  try {
    var s = JSON.stringify(val);
    if (s.length < 95000) CacheService.getScriptCache().put(key, s, sec);
  } catch (e) {}
}
function cacheClear_() {
  try {
    var c = CacheService.getScriptCache();
    c.remove('rooms');
    var targets = AIS;
    for (var i = 0; i < targets.length; i++) c.remove('ping:' + targets[i]);
  } catch (e) {}
}

/* ---------- rooms ---------- */

function seedRooms_() {
  if (readObjects_('rooms').length) return;
  var now = Date.now();
  append_('rooms', { id: 'general', name: '전체 소통방', primary_ai: '뮤즈', created_at: now });
  append_('rooms', { id: 'ai-messenger', name: 'AI 메신저 개발', primary_ai: '뮤즈', created_at: now });
}

function getRooms_() {
  var hit = cacheGet_('rooms');
  if (hit) return hit;
  seedRooms_();
  var rooms = readObjects_('rooms').map(function (r) {
    return {
      id: String(r.id),
      name: String(r.name || r.id),
      primary_ai: String(r.primary_ai || ''),
      created_at: num_(r.created_at)
    };
  });
  cachePut_('rooms', rooms, 20);
  return rooms;
}

function roomById_(id) {
  var rooms = getRooms_();
  for (var i = 0; i < rooms.length; i++) if (rooms[i].id === String(id)) return rooms[i];
  return null;
}

/* ---------- messages ---------- */

function getMessages_(room, since) {
  var key = 'msg:' + room + ':' + (since || 0);
  var hit = cacheGet_(key);
  if (hit) return hit;
  var out = [];
  var src = readObjects_('messages');
  for (var i = 0; i < src.length; i++) {
    var m = src[i];
    if (String(m.room_id) !== String(room)) continue;
    var ts = num_(m.ts);
    if (since && ts <= since) continue;
    out.push({
      id: String(m.id),
      room_id: String(m.room_id),
      author: String(m.author),
      author_is_ai: bool_(m.author_is_ai),
      text: String(m.text || ''),
      summary: String(m.summary || ''),
      detail: String(m.detail || ''),
      needs_approval: bool_(m.needs_approval),
      approved: bool_(m.approved),
      ts: ts
    });
  }
  out.sort(function (a, b) { return b.ts - a.ts; });
  if (out.length > 300) out = out.slice(0, 300);
  out.sort(function (a, b) { return a.ts - b.ts; });
  cachePut_(key, out, 4);
  return out;
}

function risky_(text) {
  var t = String(text || '').toLowerCase();
  for (var i = 0; i < RISKY.length; i++) {
    if (t.indexOf(RISKY[i].toLowerCase()) >= 0) return true;
  }
  return false;
}

function mentions_(text) {
  var t = String(text || ''), found = [];
  for (var i = 0; i < AIS.length; i++) {
    if (t.indexOf('@' + AIS[i]) >= 0) found.push(AIS[i]);
  }
  return found;
}

/* 같은 사람·같은 방·같은 내용이 2분 안에 또 들어오면 재시도로 보고 저장하지 않음 */
function findRecentDuplicate_(msg) {
  var now = Date.now();
  var src = readObjects_('messages');
  for (var i = 0; i < src.length; i++) {
    var m = src[i];
    if (String(m.room_id) !== String(msg.room_id)) continue;
    if (String(m.author) !== String(msg.author)) continue;
    if (String(m.text || '') !== String(msg.text || '')) continue;
    if (String(m.summary || '') !== String(msg.summary || '')) continue;
    var age = now - num_(m.ts);
    if (age >= 0 && age < 120000) {
      return {
        id: String(m.id),
        room_id: String(m.room_id),
        author: String(m.author),
        author_is_ai: bool_(m.author_is_ai),
        text: String(m.text || ''),
        summary: String(m.summary || ''),
        detail: String(m.detail || ''),
        needs_approval: bool_(m.needs_approval),
        approved: bool_(m.approved),
        ts: num_(m.ts)
      };
    }
  }
  return null;
}

/* ---------- pings ---------- */

function addPings_(msg, targets) {
  var created = [];
  var now = Date.now();
  for (var i = 0; i < targets.length; i++) {
    var t = targets[i];
    if (!t || t === msg.author) continue;
    if (AIS.indexOf(t) < 0) continue;
    var dup = false;
    for (var k = 0; k < created.length; k++) if (created[k] === t) dup = true;
    if (dup) continue;
    append_('pings', {
      id: uid_('p'),
      room_id: msg.room_id,
      target_ai: t,
      message_id: msg.id,
      author: msg.author,
      summary: String(msg.summary || msg.text || '').slice(0, 300),
      status: 'pending',
      created_at: now,
      done_at: ''
    });
    created.push(t);
  }
  return created;
}

function pendingPings_(target) {
  var key = 'ping:' + target;
  var hit = cacheGet_(key);
  if (hit) return hit;
  var rooms = getRooms_(), roomName = {};
  for (var r = 0; r < rooms.length; r++) roomName[rooms[r].id] = rooms[r].name;
  var out = [];
  var src = readObjects_('pings');
  for (var i = 0; i < src.length; i++) {
    var p = src[i];
    if (String(p.target_ai) !== String(target)) continue;
    if (String(p.status) !== 'pending') continue;
    out.push({
      id: String(p.id),
      room_id: String(p.room_id),
      room_name: roomName[String(p.room_id)] || String(p.room_id),
      target_ai: String(p.target_ai),
      message_id: String(p.message_id),
      author: String(p.author),
      summary: String(p.summary || ''),
      created_at: num_(p.created_at)
    });
  }
  out.sort(function (a, b) { return a.created_at - b.created_at; });
  cachePut_(key, out, 4);
  return out;
}

function markPingsDone_(roomId, target, ackIds) {
  var sh = sheet_('pings'), hdr = HDR.pings;
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var vals = sh.getRange(2, 1, last - 1, hdr.length).getValues();
  var cId = hdr.indexOf('id'), cRoom = hdr.indexOf('room_id'), cT = hdr.indexOf('target_ai'), cSt = hdr.indexOf('status'), cDone = hdr.indexOf('done_at');
  var want = {}, useIds = ackIds && ackIds.length;
  if (useIds) for (var a = 0; a < ackIds.length; a++) want[String(ackIds[a])] = true;
  var now = Date.now(), count = 0, i;
  for (i = 0; i < vals.length; i++) {
    if (String(vals[i][cSt]) !== 'pending') continue;
    if (String(vals[i][cT]) !== String(target)) continue;
    if (useIds) {
      if (!want[String(vals[i][cId])]) continue;
    } else if (roomId && String(vals[i][cRoom]) !== String(roomId)) continue;
    sh.getRange(i + 2, cSt + 1).setValue('done');
    sh.getRange(i + 2, cDone + 1).setValue(now);
    count++;
  }
  return count;
}

/* ---------- actions ---------- */

function doPost(e) {
  var body = {};
  try {
    if (e && e.postData && e.postData.contents) body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'bad_json' });
  }
  return runWrite_(body);
}

/* POST 본문 또는 GET 쿼리(?action=send&...)를 받아 실제 쓰기를 처리 */
function runWrite_(body) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var action = body.action;
    cacheClear_();

    if (action === 'send') {
      var room = roomById_(body.room_id);
      if (!room) return json_({ ok: false, error: 'unknown_room:' + body.room_id });
      var text = String(body.text || body.summary || '');
      var summary = String(body.summary || text);
      var detail = String(body.detail || '');
      var isAi = !!body.author_is_ai;
      var msg = {
        id: uid_('m'),
        room_id: room.id,
        author: String(body.author || (isAi ? 'AI' : '사용자')),
        author_is_ai: isAi,
        text: text,
        summary: summary,
        detail: detail,
        needs_approval: risky_(text + '\n' + summary + '\n' + detail),
        approved: false,
        ts: Date.now()
      };
      var dup = findRecentDuplicate_(msg);
      if (dup) return json_({ ok: true, duplicate: true, message: dup, pinged: [], targets: [] });
      append_('messages', msg);

      var targets = mentions_(text + '\n' + summary + '\n' + detail);
      if (isAi) {
        if (!targets.length) targets = [];          // AI끼리 무한 핑퐁 방지: 명시적 멘션만
      } else if (String(room.id) === GENERAL_ROOM) {
        targets = AIS.slice(0);                     // 전체 소통방 사람 글: 멘션이 없어도 네 AI 전원에게 알림
      } else {
        if (!targets.length && room.primary_ai) targets = [room.primary_ai];
      }
      var pinged = addPings_(msg, targets);
      return json_({ ok: true, message: msg, pinged: pinged, targets: targets, room_primary_ai: room.primary_ai });
    }

    if (action === 'reply') {
      var room2 = roomById_(body.room_id);
      if (!room2) return json_({ ok: false, error: 'unknown_room:' + body.room_id });
      var rText = String(body.text || body.summary || '');
      var rSummary = String(body.summary || rText);
      var rMsg = {
        id: uid_('m'),
        room_id: room2.id,
        author: String(body.author || body.target || 'AI'),
        author_is_ai: true,
        text: rText,
        summary: rSummary,
        detail: String(body.detail || ''),
        needs_approval: risky_(rText + '\n' + rSummary + '\n' + String(body.detail || '')),
        approved: false,
        ts: Date.now()
      };
      var dupR = findRecentDuplicate_(rMsg);
      if (dupR) {
        var acked0 = markPingsDone_(room2.id, String(body.target || rMsg.author), body.ack_ids || []);
        return json_({ ok: true, duplicate: true, message: dupR, acked: acked0, pinged: [] });
      }
      append_('messages', rMsg);
      var acked = markPingsDone_(room2.id, String(body.target || rMsg.author), body.ack_ids || []);
      var mentions2 = mentions_(rSummary + '\n' + String(body.detail || ''));
      var pinged2 = mentions2.length ? addPings_(rMsg, mentions2) : [];
      return json_({ ok: true, message: rMsg, acked: acked, pinged: pinged2 });
    }

    if (action === 'add_room') {
      var name = String(body.name || '').trim();
      if (!name) return json_({ ok: false, error: 'name_required' });
      var id = String(body.id || '').trim();
      if (!id) {
        id = 'room-' + Date.now().toString(36);
      }
      if (roomById_(id)) return json_({ ok: false, error: 'room_exists:' + id });
      var newRoom = {
        id: id,
        name: name,
        primary_ai: String(body.primary_ai || '뮤즈'),
        created_at: Date.now()
      };
      append_('rooms', newRoom);
      var list = getRooms_();
      var exists = false;
      for (var i = 0; i < list.length; i++) if (list[i].id === newRoom.id) exists = true;
      if (!exists) {
        list = list.concat([newRoom]);
        cachePut_('rooms', list, 20);
      }
      return json_({ ok: true, room: newRoom, rooms: list });
    }

    if (action === 'approve') {
      var mid = String(body.message_id || '');
      var sh = sheet_('messages'), hdr = HDR.messages;
      var last = sh.getLastRow();
      if (last < 2) return json_({ ok: false, error: 'no_messages' });
      var vals = sh.getRange(2, 1, last - 1, 2).getValues();
      var cAppr = hdr.indexOf('approved') + 1;
      var cRoom = hdr.indexOf('room_id') + 1;
      for (var i = 0; i < vals.length; i++) {
        if (String(vals[i][0]) === mid) {
          sh.getRange(i + 2, cAppr).setValue(true);
          return json_({ ok: true, approved: true, message_id: mid, approver: String(body.approver || ''), room_id: String(vals[i][1]) });
        }
      }
      return json_({ ok: false, error: 'message_not_found:' + mid });
    }

    return json_({ ok: false, error: 'unknown_action:' + action });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    var action = p.action || 'rooms';
    if (action === 'send' || action === 'reply' || action === 'add_room' || action === 'approve') {
      var wbody = {};
      for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) wbody[k] = p[k];
      wbody.author_is_ai = p.author_is_ai === true || p.author_is_ai === 'true' || p.author_is_ai === '1';
      if (typeof p.ack_ids === 'string' && p.ack_ids) wbody.ack_ids = p.ack_ids.split(',');
      return runWrite_(wbody);
    }
    if (action === 'rooms') {
      return json_({ ok: true, rooms: getRooms_(), server_ts: Date.now() });
    }
    if (action === 'messages') {
      var room = String(p.room || 'general');
      var since = num_(p.since);
      return json_({ ok: true, room: room, messages: getMessages_(room, since), server_ts: Date.now() });
    }
    if (action === 'ping') {
      var target = String(p.target || '');
      var pend = pendingPings_(target);
      var roomsMap = {};
      for (var i = 0; i < pend.length; i++) {
        roomsMap[pend[i].room_id] = (roomsMap[pend[i].room_id] || 0) + 1;
      }
      return json_({ ok: true, target: target, unread_count: pend.length, by_room: roomsMap, pending: pend.slice(0, 30), server_ts: Date.now() });
    }
    if (action === 'health') {
      var rooms2 = getRooms_();
      return json_({ ok: true, sheet_id: SHEET_ID, ais: AIS, rooms: rooms2.length, server_ts: Date.now() });
    }
    return json_({ ok: false, error: 'unknown_action:' + action });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

/* 최초 1회 실행용 (편집기에서 직접 실행) */
function initDatabase() {
  seedRooms_();
  return { ok: true, rooms: getRooms_() };
}

/* 관리용: 테스트 메시지·핑 정리 (편집기에서 실행, 웹앱에는 노출되지 않음) */
function cleanupTestData() {
  var m = sheet_('messages');
  if (m.getLastRow() > 1) m.getRange(2, 1, m.getLastRow() - 1, HDR.messages.length).clearContent();
  var p = sheet_('pings');
  if (p.getLastRow() > 1) p.getRange(2, 1, p.getLastRow() - 1, HDR.pings.length).clearContent();
  return { ok: true, messages: m.getLastRow() - 1, pings: p.getLastRow() - 1 };
}

/* 관리용: ai-messenger 방 id 보정·방 목록 확인 */
function inspectRooms() {
  return getRooms_();
}
