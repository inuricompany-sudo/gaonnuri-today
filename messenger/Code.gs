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
 *   {action:"send", room_id, author, author_is_ai, text, summary, detail,
 *    image_data, image_mime, image_name}
 *   {action:"reply", room_id, target, author, summary, detail, ack_ids:[]}
 *   {action:"approve", message_id, approver}
 *
 * 이미지 첨부 (v9 → v13 여러 장)
 *   send에 image_data(base64 Data URL 또는 순수 base64)가 오면
 *   Drive 'AI_메신저_이미지' 폴더에 파일로 저장하고 ANYONE_WITH_LINK·VIEW로 공유한 뒤
 *   messages 시트의 image_url에 브라우저 <img>에서 바로 뜨는 URL을 기록한다.
 *   조회 응답의 각 메시지에도 image_url이 함께 나간다.
 *   v13: images:[{image_data,image_mime,image_name}, ...] 배열을 최대 10장까지 받아
 *   장별로 저장하고 image_url(첫 장, 예전 호환) + image_urls(URL JSON 배열 열)에 기록한다.
 *   조회 응답의 각 메시지에는 image_urls 배열이 함께 나간다(사진이 없으면 []).
 *
 * 인삿말 자동 명단 (v13, 2026-12-13)
 *   members 시트(name·is_ai·first_seen·last_seen·room_id·source·source_msg_id)를 자동 생성하고
 *   기본 5명(뮤즈·홍대리·최선임·탄야깐·문대리)을 seed로 채운다. GET ?action=members로 조회.
 *   send/reply의 글 앞머리가 인삿말·자기소개·합류 선언이면 작성자를 members에 멱등 등록한다.
 *     - 첫 줄/첫 문장(80자)만 보고, 요청·질문·기능 이야기가 섞인 문장은 건너뛴다(오탐 방지).
 *     - 이름이 이미 있으면 last_seen만 갱신한다(중복 등록 없음).
 *   AIS(기본 5명) + members(is_ai=true)를 동적 병합(allAis_)해 멘션·ping 대상이 즉시 된다.
 *
 * 승인 기준 (v11, 2026-12-13)
 *   1) 요청 본문에 needs_approval 이 boolean(또는 'true'/'false')으로 오면 그 값을 그대로 쓴다.
 *   2) AI 글(author_is_ai === true 또는 action === 'reply')은 기본 needs_approval = false.
 *      명시적으로 true를 넘겼을 때만 승인 대기로 표시한다(일상 보고·개선 의견은 승인 대상 아님).
 *   3) 사람 글은 실제 외부 실행 요청일 때만 true — 메일·카톡·문자 발송 요청,
 *      시트·캘린더 수정·삭제 요청, 결제·송금·이체 요청.
 *      단순 단어 포함이 아니라 '대상 + 동작'이 같은 문장에 있어야 하고,
 *      부정·메타 표현('아닌 이상'·'오탐'·'기준'·'기능 추가'·'불편한 점' 등)이 있는 문장은 제외한다.
 *
 * 방 관리 (v12, 2026-12-13)
 *   add_room   : client_request_id 멱등 키 + 최근 30초 같은 이름·주담당 방 재사용
 *                (client_request_id는 rooms 시트 열에 남겨 캐시가 비워져도 유지)
 *   delete_room: 기본 방(general·ai-messenger) 보호, confirm_name이 방 이름과 정확히
 *                일치할 때만 rooms·messages·pings·reads 행을 함께 삭제 후 캐시 무효화
 *   notice     : rooms.notice / notice_author / notice_updated_at (빈 text면 해제)
 *   read       : reads 시트(room_id·reader·last_read_ts·updated_at) upsert.
 *                ?action=messages 응답의 각 메시지에 read_by(읽은 사람 이름)를 붙인다.
 *                읽음 기록은 자주 쓰이므로 전체 캐시를 비우지 않고 reads 키만 지운다.
 *
 * ping 규칙
 *   - general(전체 소통방)의 사람 글: 명시적 @멘션이 없어도 네 AI 전원에게 ping
 *   - 그 밖의 방 사람 글: 명시적 @멘션, 없으면 방 primary_ai
 *   - AI 글: 명시적 @멘션이 있을 때만 (무한 핑퐁 방지)
 *
 * 캐시 (CacheService)
 *   네 AI의 ping 감시와 웹 UI의 4초 폴링이 모두 이 하나의 스크립트를 호출하므로,
 *   모든 읽기가 CacheService 스크립트 캐시를 거친다.
 *   - rooms 60초 · pings(pending) 60초 · messages(방 단위) 5초
 *     (Apps Script 캐시는 실행 인스턴스 사이 전파가 늦어 무효화가 즉시 닿지 않을 수 있어
 *      messages TTL을 짧게 두어 최대 지연을 TTL로 묶는다.)
 *   - messages는 방 단위, since 필터는 메모리에서 → since가 매번 달라져도 캐시가 산다.
 *   - pings는 'pending' 행만 한 번에 캐시 → 네 AI가 같은 캐시를 나눠 쓴다.
 *   - 쓰기는 runWrite_ 진입·종료에서 removeAll() + 세대(gen) 교체로 무효화하고,
 *     쓰기 직후 바뀐 방·ping·방목록을 새 세대와 직전 세대로 다시 채워 넣는다(write-through).
 *   - 값이 90,000자를 넘으면(스크립트 캐시 키 100KB 한도) 캐시를 건너뛰고 시트를 직접 읽는다.
 */
var SHEET_ID = '1di3L5xSwHOftnNlTaPGD5wPDXx9b-sn6vj9ClqvgR0o';
var AIS = ['뮤즈', '황PM', '최선임', '탄야깐', '문대리'];
var GENERAL_ROOM = 'general';
/* 승인 판정용 어휘 (v22) — 실제 외부 발송·삭제·결제 지시만 판정 (질문·현황·일반 지시 제외) */
var APPROVAL_TARGETS = [
  '메일', '이메일', 'mail', '카톡', '카카오톡', '문자', 'sms', '알림톡',
  '결제', '송금', '이체', '입금', '파일', '행', '데이터', '기록', '계정', '방'
];
var APPROVAL_ACTIONS = [
  '발송', '보내', '보낼', '전송', '송신', '삭제', '지워', '지우', '결제', '송금', '이체', '입금'
];
/* 같은 문장에 이 표현이 있으면 실행 요청이 아니라 질문·현황·설명·의견·부정으로 본다 */
var APPROVAL_SKIP = [
  '아닌', '아니', '아님', '않', '말고', '빼고', '제외', '이외', '외에', '없이', '필요 없', '필요없',
  '안 해', '안해', '오탐', '기준', '기능 추가', '기능추가', '불편', '개선 의견', '개선의견', '승인',
  '뭐지', '이유', '왜 ', '어때', '맞나', '맞아', '인가', '인지', '한지', '됐나', '되었나', '했나', '했어', '했지',
  '확인해', '알려줘', '설명', '원인'
];
var APPROVAL_SKIP_EN = ['not ', 'no need', 'without', 'false positive', 'criteria', 'rule'];
var HDR = {
  rooms: ['id', 'name', 'primary_ai', 'created_at', 'notice', 'notice_author', 'notice_updated_at', 'client_request_id', 'sort_order', 'auto_mention_ais'],
  messages: ['id', 'room_id', 'author', 'author_is_ai', 'text', 'summary', 'detail', 'needs_approval', 'approved', 'ts', 'image_url', 'image_name', 'image_urls', 'reply_to_id', 'reply_to_author', 'reply_to_text'],
  pings: ['id', 'room_id', 'target_ai', 'message_id', 'author', 'summary', 'status', 'created_at', 'done_at'],
  reads: ['room_id', 'reader', 'last_read_ts', 'updated_at'],
  members: ['name', 'is_ai', 'first_seen', 'last_seen', 'room_id', 'source', 'source_msg_id']
};

var CACHE_PREFIX = 'v6:';
var CODE_VERSION = 24;
var DEFAULT_ROOMS = ['general', 'ai-messenger'];   // 삭제 금지
var ADD_ROOM_DEDUPE_MS = 30000;                    // 같은 이름·주담당 방 재사용 창
var IMAGE_FOLDER = 'AI_메신저_이미지';
var MAX_IMAGES = 10;                                 // 한 글에 첨부할 수 있는 사진 수
var MAX_IMAGE_B64 = 4000000;   // base64 문자수 상한(약 3MB 원본) — 넉넉히 두고 클라이언트가 1200px JPEG로 줄여 보낸다
var IMAGE_EXT = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
/* messages TTL은 짧게(5초): Apps Script 캐시는 실행 인스턴스 사이 전파가 늦어
 * 무효화가 즉시 닿지 않을 수 있으므로, TTL 만료로 최대 지연을 보장한다. */
var TTL = { rooms: 60, messages: 5, pings: 60, reads: 10, members: 60 };
var MAX_CACHE_CHARS = 90000;   // 스크립트 캐시 값 100KB 한도 여유분
var MSG_LIMIT = 300;           // 방 하나당 응답·캐시 최대 건수
var MSG_TAIL_ROWS = 800;       // 메시지 시트에서 읽는 최근 행 수
var PING_SCAN_ROWS = 5000;     // pings 시트에서 pending을 찾는 최근 행 수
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

/* ---------- 캐시 ----------
 * 세대(gen) 키를 함께 쓴다: 읽기는 요청 시작 시점의 gen을 읽고 그 세대에만 저장한다.
 * 쓰기는 gen을 새 값으로 바꾸므로, 쓰기 도중에 낀 읽기가 옛 데이터를 캐시에 되살려도
 * 새 요청은 그 캐시를 보지 않는다(새 글·답장이 즉시 보임).
 */

function cacheGen_() {
  try {
    var c = CacheService.getScriptCache();
    var g = c.get('gen');
    if (g) return g;
    g = 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    c.put('gen', g, 21600);
    return g;
  } catch (e) { return 'gen0'; }
}

function cacheGet_(gen, key) {
  try {
    var hit = CacheService.getScriptCache().get(CACHE_PREFIX + gen + ':' + key);
    return hit ? JSON.parse(hit) : null;
  } catch (e) { return null; }
}
function cachePut_(gen, key, val, sec) {
  try {
    var s = JSON.stringify(val);
    if (s.length > MAX_CACHE_CHARS) return false;
    CacheService.getScriptCache().put(CACHE_PREFIX + gen + ':' + key, s, sec);
    return true;
  } catch (e) { return false; }
}
/* 쓰기 전·후에 세대를 바꾸고 캐시를 비운다(여러 AI·브라우저가 같은 캐시를 공유하므로) */
function cacheDrop_() {
  try {
    CacheService.getScriptCache().removeAll();
    CacheService.getScriptCache().put('gen', 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), 21600);
  } catch (e) {}
}
/* 쓰기 직후, 바뀔 수 있는 캐시를 새 세대·직전 세대에 미리 채워 둔다(write-through) */
function primeCaches_(roomId, gens) {
  try {
    var rooms = readRooms_();
    var pend = readPendingPings_();
    var msgs = roomId ? buildRoomMessages_(roomId) : null;
    for (var g = 0; g < gens.length; g++) {
      var gen = gens[g];
      if (!gen) continue;
      cachePut_(gen, 'rooms', rooms, TTL.rooms);
      cachePut_(gen, 'pings:pending', fitList_(pend), TTL.pings);
      if (msgs) cachePut_(gen, 'msg:' + roomId, msgs, TTL.messages);
    }
  } catch (e) {}
}
/* 캐시 값이 너무 커지면 오래된 항목부터 덜어낸다 */
function fitList_(arr) {
  var s = JSON.stringify(arr);
  if (s.length <= MAX_CACHE_CHARS) return arr;
  var out = arr.slice(0);
  while (out.length > 20 && s.length > MAX_CACHE_CHARS) {
    out = out.slice(Math.max(1, Math.floor(out.length * 0.15)));
    s = JSON.stringify(out);
  }
  return out;
}

/* ---------- 시트 읽기 ---------- */

function readObjects_(name) {
  var sh = sheet_(name);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var hdr = HDR[name];
  var vals = sh.getRange(2, 1, last - 1, hdr.length).getValues();
  return toObjects_(hdr, vals);
}

/* 최근 maxRows 행만 읽어 시트가 커져도 읽기 시간이 늘지 않게 한다 */
function readObjectsTail_(name, maxRows) {
  var sh = sheet_(name);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var start = Math.max(2, last - maxRows + 1);
  var hdr = HDR[name];
  var vals = sh.getRange(start, 1, last - start + 1, hdr.length).getValues();
  return toObjects_(hdr, vals);
}

function toObjects_(hdr, vals) {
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

/* 시트 헤더가 코드의 HDR과 다르면(새 컬럼 추가) 1행을 맞춰 준다. 실행당 시트별 1회만 확인한다. */
var _ensured = {};
function ensureColumns_(name) {
  if (_ensured[name]) return;
  _ensured[name] = true;
  try {
    var sh = sheet_(name), hdr = HDR[name];
    var width = Math.max(hdr.length, sh.getLastColumn());
    var cur = sh.getRange(1, 1, 1, width).getValues()[0] || [];
    var same = true;
    for (var i = 0; i < hdr.length; i++) if (String(cur[i] || '') !== hdr[i]) { same = false; break; }
    if (!same) sh.getRange(1, 1, 1, hdr.length).setValues([hdr]);
  } catch (e) { _ensured[name] = false; }
}

function appendMany_(name, objs) {
  if (!objs || !objs.length) return;
  ensureColumns_(name);
  var hdr = HDR[name];
  var rows = [];
  for (var i = 0; i < objs.length; i++) {
    var o = objs[i], r = [];
    for (var j = 0; j < hdr.length; j++) {
      var v = o[hdr[j]];
      r.push(cell_(v === undefined || v === null ? '' : v));
    }
    rows.push(r);
  }
  var sh = sheet_(name);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, hdr.length).setValues(rows);
}
/* setValues가 '='로 시작하는 글을 수식으로 해석하지 않게 막는다 */
function cell_(v) {
  if (typeof v === 'string' && v.charAt(0) === '=') return "'" + v;
  return v;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function num_(v) { var n = Number(v); return isNaN(n) ? 0 : n; }
function bool_(v) { return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1'; }
function uid_(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function str_(v) { return v === null || v === undefined ? '' : String(v); }

/* ---------- rooms ---------- */

function seedRooms_(existing) {
  if (existing && existing.length) return;
  var now = Date.now();
  appendMany_('rooms', [
    { id: 'general', name: '전체 소통방', primary_ai: '뮤즈', created_at: now },
    { id: 'ai-messenger', name: 'AI 메신저 개발', primary_ai: '뮤즈', created_at: now }
  ]);
}

function parseAutoMentionAis_(rawVal, primaryAi, roomId) {
  var s = String(rawVal === undefined || rawVal === null ? '' : rawVal).trim();
  if (s) {
    try {
      var arr = JSON.parse(s);
      if (Array.isArray(arr)) {
        var out = [];
        for (var i = 0; i < arr.length; i++) {
          var v = String(arr[i] || '').trim();
          if (v && out.indexOf(v) < 0) out.push(v);
        }
        return out;
      }
    } catch (e) {}
  }
  if (String(roomId) === GENERAL_ROOM) return allAis_().slice(0);
  return primaryAi ? [primaryAi] : [];
}

function readRooms_() {
  ensureColumns_('rooms');
  var raw = readObjects_('rooms');
  var needBackfill = false;
  var mapped = raw.map(function (r, idx) {
    var so = num_(r.sort_order);
    if (!so) needBackfill = true;
    var pAi = str_(r.primary_ai || '');
    var rid = str_(r.id);
    return {
      id: rid,
      name: str_(r.name || r.id),
      primary_ai: pAi,
      auto_mention_ais: parseAutoMentionAis_(r.auto_mention_ais, pAi, rid),
      created_at: num_(r.created_at),
      notice: str_(r.notice || ''),
      notice_author: str_(r.notice_author || ''),
      notice_updated_at: num_(r.notice_updated_at),
      client_request_id: str_(r.client_request_id || ''),
      sort_order: so || (idx + 1)
    };
  });
  mapped.sort(function (a, b) {
    return (a.sort_order - b.sort_order) || (a.created_at - b.created_at);
  });
  if (needBackfill && mapped.length) {
    try {
      var rsh = sheet_('rooms'), rhdr = HDR.rooms;
      var cOrder = rhdr.indexOf('sort_order');
      var rlast = rsh.getLastRow();
      if (rlast >= 2 && cOrder >= 0) {
        var rids = rsh.getRange(2, 1, rlast - 1, 1).getValues();
        var orderMap = {};
        for (var i = 0; i < mapped.length; i++) {
          mapped[i].sort_order = i + 1;
          orderMap[mapped[i].id] = i + 1;
        }
        var outOrders = [];
        for (var j = 0; j < rids.length; j++) {
          outOrders.push([orderMap[String(rids[j][0])] || (j + 1)]);
        }
        rsh.getRange(2, cOrder + 1, outOrders.length, 1).setValues(outOrders);
      }
    } catch (eBackfill) {}
  }
  return mapped;
}

function parseStatusTag_(text) {
  var m = String(text || '').match(/\[상태:\s*(개발\s*중|검수\s*중|검수\s*대기|작업\s*중|배포\s*중|수정\s*중|승인\s*대기|완료|대기)(?:\s+@?(뮤즈|황PM|최선임|탄야깐|문대리|홍대리))?\s*\]/);
  if (!m) return null;
  var phase = m[1].replace(/\s+/g, '');
  var who = m[2] ? String(m[2]).trim() : '';
  if (phase === '승인대기') return { kind: 'approval', label: '내 승인 대기' };
  if (phase === '완료') return { kind: 'done', label: '완료' };
  if (phase === '대기') return { kind: 'idle', label: '대기' };
  var spaced = phase.replace(/(중|대기)$/, ' $1');
  return { kind: 'working', label: (who ? who + ' ' : '') + spaced };
}

function roomStatus_(info) {
  if (!info || !info.recent || !info.recent.length) return { kind: 'idle', label: '대기', waiting_reply: false };
  var ais = ['뮤즈', '황PM', '최선임', '탄야깐', '문대리', '홍대리'];
  var isAi = function (n) { return ais.indexOf(String(n || '').trim()) >= 0; };
  var recent = info.recent.slice().sort(function (a, b) { return b.ts - a.ts; });
  var latest = recent[0];
  var waitingReply = !!(latest && latest.author && !isAi(latest.author));

  if (info.approval > 0) {
    return {
      kind: 'approval',
      label: '내 승인 대기' + (info.approval > 1 ? ' ' + info.approval + '건' : ''),
      waiting_reply: waitingReply
    };
  }

  for (var i = 0; i < recent.length; i++) {
    var msg = recent[i];
    var author = String(msg.author || '').trim();
    var fullText = String(msg.text || '');
    var tagged = parseStatusTag_(fullText);
    if (tagged) {
      tagged.waiting_reply = waitingReply;
      return tagged;
    }
    if (!author || !isAi(author)) continue;
    var head = fullText.slice(0, 400).trim();
    if (!head) continue;
    if (/^(네|예|넵|확인했습니다|확인했어요|감사합니다|고맙습니다|잘\s*부탁드립니다|알겠습니다)[.!~\s]*$/.test(head)) continue;
    if (/승인\s*(대기|부탁|해\s*주|요청|필요)/.test(head) && !/승인(됨|완료|받았)/.test(head)) {
      return { kind: 'approval', label: '내 승인 대기', waiting_reply: waitingReply };
    }
    if (/(전 항목|모두|배포|반영|수정|작업|검수|확인|처리|완료)[^\n]{0,20}(완료|PASS|통과|끝났|마쳤)/i.test(head) ||
        /^(완료|\[[^\]]*업무\s*종료\])/.test(head)) {
      return { kind: 'done', label: '완료', waiting_reply: waitingReply };
    }
    if (/(검수|확인|재검증)\s*(부탁|요청)/.test(head)) {
      var who = head.match(/@(황PM|최선임|뮤즈|탄야깐|문대리|홍대리)/) ||
                head.match(/(황PM|최선임|뮤즈|탄야깐|문대리|홍대리)\s*(님)?[^\n]{0,20}(검수|확인|재검증)\s*(부탁|요청)/);
      return { kind: 'working', label: (who ? who[1] + ' ' : '') + '검수 대기', waiting_reply: waitingReply };
    }
    var phase = head.match(/(검수|배포|개발|작업|수정|확인|재검증|빌드|반영|점검)\s*중/);
    if (phase) {
      return { kind: 'working', label: author + ' ' + phase[1] + ' 중', waiting_reply: waitingReply };
    }
    if (/(착수|시작)(합니다|하겠습니다|했|했습니다)/.test(head) || /진행\s*중/.test(head) || /\[[^\]]*업무\s*시작\]/.test(head)) {
      return { kind: 'working', label: author + ' 작업 중', waiting_reply: waitingReply };
    }
  }
  return { kind: 'idle', label: '대기', waiting_reply: waitingReply };
}

function enrichRooms_(rooms, reader) {
  var rdr = String(reader || '').trim();
  var gen = cacheGen_();
  var ckey = 'enriched_rooms:' + (rdr || '_');
  var hit = cacheGet_(gen, ckey);
  if (hit && hit.length !== undefined) return hit;

  var srcMsgs = readObjectsTail_('messages', MSG_TAIL_ROWS);
  var lastByRoom = {};
  var msgsByRoom = {};
  var statusByRoom = {};
  for (var mi = 0; mi < srcMsgs.length; mi++) {
    var row = srcMsgs[mi];
    var rid = str_(row.room_id);
    if (!rid) continue;
    var ts = num_(row.ts);
    if (!statusByRoom[rid]) statusByRoom[rid] = { approval: 0, recent: [] };
    if (bool_(row.needs_approval) && !bool_(row.approved)) statusByRoom[rid].approval++;
    statusByRoom[rid].recent.push({ ts: ts, author: str_(row.author || ''),
      text: str_(row.summary || row.text || '') });
    if (!lastByRoom[rid] || ts >= lastByRoom[rid].ts) {
      lastByRoom[rid] = {
        ts: ts,
        author: str_(row.author || ''),
        summary: str_(row.summary || ''),
        text: str_(row.text || ''),
        image_url: str_(row.image_url || ''),
        image_urls: imageUrls_(row.image_urls, row.image_url)
      };
    }
    if (!msgsByRoom[rid]) msgsByRoom[rid] = [];
    msgsByRoom[rid].push({ ts: ts, author: str_(row.author || '') });
  }

  var pendPings = allPendingPings_();
  var overdueByRoom = {};
  for (var pi = 0; pi < pendPings.length; pi++) {
    var p = pendPings[pi];
    var prid = str_(p.room_id);
    var pt = str_(p.target_ai);
    var pts = num_(p.created_at);
    if (!prid || !pt || !pts) continue;
    var rlist = msgsByRoom[prid] || [];
    var replied = false;
    for (var rj = 0; rj < rlist.length; rj++) {
      if (rlist[rj].author === pt && rlist[rj].ts > pts) { replied = true; break; }
    }
    if (!replied) {
      if (!overdueByRoom[prid]) overdueByRoom[prid] = { since: pts, ais: [pt] };
      else {
        if (pts < overdueByRoom[prid].since) overdueByRoom[prid].since = pts;
        if (overdueByRoom[prid].ais.indexOf(pt) < 0) overdueByRoom[prid].ais.push(pt);
      }
    }
  }

  var readMap = {};
  if (rdr) {
    var allReads = readReads_();
    for (var ri = 0; ri < allReads.length; ri++) {
      if (String(allReads[ri].reader) === rdr) {
        readMap[String(allReads[ri].room_id)] = num_(allReads[ri].last_read_ts);
      }
    }
  }

  var out = rooms.map(function (r) {
    var copy = {};
    for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) copy[k] = r[k];
    var last = lastByRoom[r.id] || null;
    copy.last_message_text = last ? str_(last.summary || last.text || (last.image_url || (last.image_urls && last.image_urls.length) ? '사진을 보냈습니다.' : '')) : '';
    copy.last_message_author = last ? str_(last.author || '') : '';
    copy.last_message_ts = last ? num_(last.ts) : 0;
    copy.last_message_has_image = last ? !!(last.image_url || (last.image_urls && last.image_urls.length)) : false;
    var lastReadTs = rdr ? (readMap[r.id] || 0) : 0;
    var unread = 0;
    if (rdr && msgsByRoom[r.id]) {
      var rmsgs = msgsByRoom[r.id];
      for (var j = 0; j < rmsgs.length; j++) {
        if (rmsgs[j].ts > lastReadTs && rmsgs[j].author !== rdr) unread++;
      }
    }
    copy.last_read_ts = lastReadTs;
    copy.unread_count = unread;
    var st = roomStatus_(statusByRoom[r.id]);
    copy.status_kind = st.kind;
    copy.status_label = st.label;
    copy.waiting_reply = !!st.waiting_reply;
    var ov = overdueByRoom[r.id] || null;
    copy.overdue_since = ov ? ov.since : 0;
    copy.overdue_ais = ov ? ov.ais : [];
    return copy;
  });

  cachePut_(gen, ckey, out, 20);
  return out;
}

function getRooms_() {
  var gen = cacheGen_();
  var hit = cacheGet_(gen, 'rooms');
  if (hit && hit.length !== undefined) return hit;
  var rooms = readRooms_();
  if (!rooms.length) {
    seedRooms_(rooms);
    rooms = readRooms_();
  }
  cachePut_(gen, 'rooms', rooms, TTL.rooms);
  return rooms;
}

function roomById_(id) {
  var rooms = getRooms_();
  for (var i = 0; i < rooms.length; i++) if (rooms[i].id === String(id)) return rooms[i];
  return null;
}

/* ---------- messages ---------- */

function messageObj_(m) {
  return {
    id: str_(m.id),
    room_id: str_(m.room_id),
    author: str_(m.author),
    author_is_ai: bool_(m.author_is_ai),
    text: str_(m.text || ''),
    summary: str_(m.summary || ''),
    detail: str_(m.detail || ''),
    needs_approval: bool_(m.needs_approval),
    approved: bool_(m.approved),
    ts: num_(m.ts),
    image_url: str_(m.image_url || ''),
    image_urls: imageUrls_(m.image_urls, m.image_url),
    reply_to_id: str_(m.reply_to_id || ''),
    reply_to_author: str_(m.reply_to_author || ''),
    reply_to_text: str_(m.reply_to_text || '')
  };
}

function resolveReply_(roomId, replyToId) {
  var rid = String(replyToId || '').trim();
  if (!rid) return { ok: true, id: '', author: '', text: '', target_ai: '' };
  var src = readObjectsTail_('messages', MSG_TAIL_ROWS);
  var orig = null;
  for (var i = src.length - 1; i >= 0; i--) {
    if (String(src[i].id) === rid) { orig = src[i]; break; }
  }
  if (!orig) return { ok: false, error: 'reply_target_not_found' };
  if (String(orig.room_id) !== String(roomId)) return { ok: false, error: 'reply_target_wrong_room' };
  var raw = str_(orig.text || orig.summary || '').replace(/\s+/g, ' ').trim();
  if (!raw && (orig.image_url || orig.image_urls)) raw = '[사진]';
  var snap = raw.slice(0, 200);
  var author = str_(orig.author);
  var ais = allAis_();
  var targetAi = (bool_(orig.author_is_ai) && ais.indexOf(author) >= 0) ? author : '';
  return { ok: true, id: str_(orig.id), author: author, text: snap, target_ai: targetAi };
}

/* image_urls(JSON 배열 열) → 배열. 예전 글은 image_url 한 장으로 채운다. */
function imageUrls_(raw, first) {
  var out = [];
  try {
    var a = JSON.parse(String(raw || ''));
    if (Object.prototype.toString.call(a) === '[object Array]') {
      for (var i = 0; i < a.length; i++) if (typeof a[i] === 'string' && a[i]) out.push(a[i]);
    }
  } catch (e) {}
  if (!out.length && first) out.push(str_(first));
  return out;
}

/* 방 하나의 최근 메시지(오래된 → 최신). 캐시는 방 단위 60초, since는 메모리 필터 */
/* 방 하나의 최근 메시지(오래된 → 최신)를 시트에서 만들어 낸다 */
function buildRoomMessages_(room) {
  var src = readObjectsTail_('messages', MSG_TAIL_ROWS);
  var out = [];
  for (var i = 0; i < src.length; i++) {
    if (String(src[i].room_id) !== String(room)) continue;
    out.push(messageObj_(src[i]));
  }
  out.sort(function (a, b) { return a.ts - b.ts; });
  if (out.length > MSG_LIMIT) out = out.slice(out.length - MSG_LIMIT);
  return fitList_(out);
}

/* 방 하나의 최근 메시지(오래된 → 최신). 캐시는 방 단위, since는 메모리 필터.
 * 응답에는 읽은 사람(read_by)을 붙인다. 메시지 캐시에는 read_by를 넣지 않고
 * 요청마다 복사본에 붙여, 읽음 기록이 바뀌어도 메시지 캐시가 낡지 않게 한다. */
function getMessages_(room, since) {
  var gen = cacheGen_();
  var key = 'msg:' + room;
  var all = cacheGet_(gen, key);
  if (!all) {
    all = buildRoomMessages_(room);
    cachePut_(gen, key, all, TTL.messages);
  }
  var reads = roomReads_(room);
  var out = [];
  for (var k = 0; k < all.length; k++) {
    if (since && !(all[k].ts > since)) continue;
    var m = {}, src = all[k];
    for (var f in src) if (Object.prototype.hasOwnProperty.call(src, f)) m[f] = src[f];
    m.read_by = readByFor_(src, reads);
    out.push(m);
  }
  return out;
}

/* 이전 글 전체 보기: before_ts 이전 글을 시트 전체에서 찾아 최신 limit건만 돌려준다.
 * 평소 조회(buildRoomMessages_)는 최근 행·300건으로 제한되므로, 그보다 오래된 글은
 * 이 경로로만 닿을 수 있다. 새 AI 온보딩처럼 처음 글까지 읽어야 할 때 쓴다. */
function getHistory_(room, beforeTs, lim) {
  var src = readObjects_('messages');
  var out = [];
  for (var i = 0; i < src.length; i++) {
    if (String(src[i].room_id) !== String(room)) continue;
    var m = messageObj_(src[i]);
    if (beforeTs > 0 && !(m.ts < beforeTs)) continue;
    out.push(m);
  }
  out.sort(function (a, b) { return a.ts - b.ts; });
  var effLim = lim > 0 ? Math.min(MSG_LIMIT, lim) : 50;
  var hasMore = out.length > effLim;
  if (hasMore) out = out.slice(out.length - effLim);
  var reads = roomReads_(room);
  for (var k = 0; k < out.length; k++) out[k].read_by = readByFor_(out[k], reads);
  return { messages: out, has_more: hasMore };
}

/* ---------- 읽음 기록(reads) ---------- */

function readCacheKey_(room) { return 'reads|room|' + room; }

function readReads_() {
  ensureColumns_('reads');
  return readObjects_('reads').map(function (r) {
    return {
      room_id: str_(r.room_id),
      reader: str_(r.reader),
      last_read_ts: num_(r.last_read_ts),
      updated_at: num_(r.updated_at)
    };
  });
}

/* 방 하나의 읽음 상태. 읽음은 자주 바뀌므로 짧은 TTL(10초) + 쓰기 때 키만 삭제 */
function roomReads_(room) {
  var key = readCacheKey_(room);
  try {
    var hit = CacheService.getScriptCache().get(key);
    if (hit) return JSON.parse(hit);
  } catch (e) {}
  var all = readReads_(), out = [];
  for (var i = 0; i < all.length; i++) if (String(all[i].room_id) === String(room)) out.push(all[i]);
  try {
    var s = JSON.stringify(out);
    if (s.length < MAX_CACHE_CHARS) CacheService.getScriptCache().put(key, s, TTL.reads);
  } catch (e2) {}
  return out;
}

function readByFor_(msg, reads) {
  var out = [];
  for (var i = 0; i < reads.length; i++) {
    var r = reads[i];
    if (!r.reader || String(r.reader) === String(msg.author)) continue;
    if (num_(r.last_read_ts) >= num_(msg.ts)) out.push(String(r.reader));
  }
  return out;
}

/* room_id+reader 행이 있으면 last_read_ts를 뒤로만 늘리고, 없으면 새로 만든다 */
function upsertRead_(roomId, reader, ts) {
  var room = str_(roomId), rd = str_(reader).trim();
  if (!room || !rd) return null;
  ensureColumns_('reads');
  var sh = sheet_('reads'), hdr = HDR.reads, now = Date.now(), when = num_(ts) || now;
  var last = sh.getLastRow();
  if (last >= 2) {
    var vals = sh.getRange(2, 1, last - 1, hdr.length).getValues();
    for (var i = 0; i < vals.length; i++) {
      if (String(vals[i][0]) !== room || String(vals[i][1]) !== rd) continue;
      var nv = Math.max(num_(vals[i][2]), when);
      sh.getRange(2 + i, 3).setValue(nv);
      sh.getRange(2 + i, 4).setValue(now);
      return { room_id: room, reader: rd, last_read_ts: nv, updated_at: now };
    }
  }
  appendMany_('reads', [{ room_id: room, reader: rd, last_read_ts: when, updated_at: now }]);
  return { room_id: room, reader: rd, last_read_ts: when, updated_at: now };
}

/* 조건에 맞는 행만 지우고 나머지를 위로 당긴다(방 삭제용). 지운 행 수를 돌려준다. */
function deleteRowsWhere_(name, pred) {
  ensureColumns_(name);
  var sh = sheet_(name), hdr = HDR[name];
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var vals = sh.getRange(2, 1, last - 1, hdr.length).getValues();
  var keep = [], del = 0;
  for (var i = 0; i < vals.length; i++) {
    var o = {}, empty = true;
    for (var j = 0; j < hdr.length; j++) {
      o[hdr[j]] = vals[i][j];
      if (vals[i][j] !== '' && vals[i][j] !== null) empty = false;
    }
    if (!empty && pred(o)) { del++; continue; }
    keep.push(vals[i]);
  }
  if (!del) return 0;
  sh.getRange(2, 1, last - 1, hdr.length).clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, hdr.length).setValues(keep);
  return del;
}

/* 요청 본문의 needs_approval 값을 판정: true / false / null(명시 없음) */
function approvalFlag_(v) {
  if (v === true) return true;
  if (v === false) return false;
  if (v === null || v === undefined) return null;
  var s = String(v).trim().toLowerCase();
  if (!s) return null;
  if (s === 'true' || s === '1' || s === 'yes' || s === 'y') return true;
  if (s === 'false' || s === '0' || s === 'no' || s === 'n') return false;
  return null;
}

function hasAny_(low, list) {
  for (var i = 0; i < list.length; i++) if (low.indexOf(list[i]) >= 0) return true;
  return false;
}

/* 사람 글: 실제 외부 발송·삭제·결제 지시인가.
 * 질문('?'/'？'/의문 표현)·현황/과거 언급·설명·부정 문장은 건너뛴다. */
function needsApprovalForHuman_(text) {
  var sents = String(text || '').match(/[^.!?\n\r。？！;·]+[.!?。？！]?/g) || [];
  for (var i = 0; i < sents.length; i++) {
    var raw = String(sents[i] || '').trim();
    if (!raw) continue;
    if (/[?？]$/.test(raw) || raw.indexOf('?') >= 0 || raw.indexOf('？') >= 0) continue;
    var low = raw.toLowerCase();
    if (hasAny_(low, APPROVAL_SKIP) || hasAny_(low, APPROVAL_SKIP_EN)) continue;
    if (hasAny_(low, APPROVAL_TARGETS) && hasAny_(low, APPROVAL_ACTIONS)) return true;
  }
  return false;
}

/* 최종 승인 플래그: 명시값 우선 → AI 글은 기본 false → 사람 글만 실행 요청 판정 */
function resolveApproval_(body, isAi, text) {
  var flag = approvalFlag_(body ? body.needs_approval : null);
  if (flag !== null) return flag;
  if (isAi) return false;
  return needsApprovalForHuman_(text);
}

function mentions_(text) {
  var t = String(text || ''), found = [];
  var ais = allAis_();
  for (var i = 0; i < ais.length; i++) {
    if (t.indexOf('@' + ais[i]) >= 0 && found.indexOf(ais[i]) < 0) found.push(ais[i]);
  }
  return found;
}

/* ---------- members (인삿말 자동 명단, v13) ---------- */

function readMembers_() {
  ensureColumns_('members');
  return readObjects_('members').map(function (m) {
    return {
      name: str_(m.name).trim(),
      is_ai: bool_(m.is_ai),
      first_seen: num_(m.first_seen),
      last_seen: num_(m.last_seen),
      room_id: str_(m.room_id),
      source: str_(m.source),
      source_msg_id: str_(m.source_msg_id)
    };
  }).filter(function (m) { return !!m.name; });
}

function seedMembers_() {
  var now = Date.now(), rows = [];
  for (var i = 0; i < AIS.length; i++) {
    rows.push({ name: AIS[i], is_ai: true, first_seen: now, last_seen: now, room_id: '', source: 'seed', source_msg_id: '' });
  }
  appendMany_('members', rows);
}

/* 명단(캐시 60초). 비어 있으면 기본 5명을 seed로 채운다. */
function getMembers_() {
  var gen = cacheGen_();
  var hit = cacheGet_(gen, 'members');
  if (hit && hit.length !== undefined) return hit;
  var list = readMembers_();
  if (!list.length) {
    seedMembers_();
    list = readMembers_();
  }
  cachePut_(gen, 'members', list, TTL.members);
  return list;
}

function membersCacheClear_() {
  try { CacheService.getScriptCache().remove(CACHE_PREFIX + cacheGen_() + ':members'); } catch (e) {}
}

/* 기본 5명 + members(is_ai=true) — 멘션·ping 대상 */
function allAis_() {
  var list = AIS.slice(0);
  try {
    var ms = getMembers_();
    for (var i = 0; i < ms.length; i++) {
      if (!ms[i].is_ai) continue;
      if (list.indexOf(ms[i].name) < 0) list.push(ms[i].name);
    }
  } catch (e) {}
  return list;
}

/* 인사·자기소개·합류 선언인가. 요청·질문·기능 이야기가 섞인 문장은 false. */
var GREET_PATTERNS = [
  /^(안녕하세요|안녕하십니까|안녕하신가요|안녕하세용|반갑습니다|반가워요|반갑사와요|하이|헬로|hello|hi)(?![a-z])/i,
  /(합류|참여|참가|조인|join)\s*(했|합니다|했습니다|함|하겠|할게|드립니다|합니다)/,
  /(입니다|이에요|예요|이라고\s*합니다|라고\s*합니다|라고\s*해요)\s*[!~.ㅋㅎㅎ]*$/
];
var GREET_SKIP = [
  '해주세요', '해줘', '해 주세요', '해달라', '부탁', '요청', '기능', '버그', '오류', '수정', '삭제',
  '추가', '알려', '확인', '왜', '어떻게', '가능', '진행', '작업', '?', '？'
];

function isJoiningGreeting_(text) {
  var t = String(text || '').trim();
  if (!t) return false;
  var first = t.split(/[\n\r]/)[0].trim();
  var cut = first.search(/[.?!。？！]/);
  var head = cut >= 0 ? first.slice(0, cut + 1) : first;
  head = head.slice(0, 80).trim();
  if (!head) return false;
  var low = head.toLowerCase();
  for (var i = 0; i < GREET_SKIP.length; i++) if (low.indexOf(GREET_SKIP[i]) >= 0) return false;
  for (var j = 0; j < GREET_PATTERNS.length; j++) if (GREET_PATTERNS[j].test(head)) return true;
  return false;
}

/* 이미 있는 이름이면 last_seen·room_id만 갱신 */
function touchMember_(name, roomId, ts) {
  var sh = sheet_('members'), hdr = HDR.members;
  var last = sh.getLastRow();
  if (last < 2) return false;
  var vals = sh.getRange(2, 1, last - 1, hdr.length).getValues();
  var cLast = hdr.indexOf('last_seen'), cRoom = hdr.indexOf('room_id');
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim() !== name) continue;
    sh.getRange(2 + i, cLast + 1).setValue(ts);
    if (roomId) sh.getRange(2 + i, cRoom + 1).setValue(roomId);
    return true;
  }
  return false;
}

/* 인삿말을 남긴 작성자를 members에 멱등 등록. 반환 {name,is_ai,already} 또는 null */
function registerMember_(author, isAi, roomId, msgId, text) {
  var name = str_(author).trim();
  if (!name) return null;
  if (!isJoiningGreeting_(text)) return null;
  try {
    ensureColumns_('members');
    var now = Date.now(), list = readMembers_();
    for (var i = 0; i < list.length; i++) {
      if (list[i].name !== name) continue;
      touchMember_(name, roomId, now);
      membersCacheClear_();
      return { name: name, is_ai: list[i].is_ai, already: true };
    }
    appendMany_('members', [{
      name: name, is_ai: !!isAi, first_seen: now, last_seen: now,
      room_id: str_(roomId), source: 'greeting', source_msg_id: str_(msgId)
    }]);
    membersCacheClear_();
    return { name: name, is_ai: !!isAi, already: false };
  } catch (e) {
    return null;
  }
}

/* send의 사진 목록을 배열로 정규화(예전 image_data 단일 첨부도 호환) */
function normalizeImages_(body) {
  var out = [];
  if (!body) return out;
  var list = body.images;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch (e) { list = null; }
  }
  if (Object.prototype.toString.call(list) === '[object Array]') {
    for (var i = 0; i < list.length && i < 50; i++) {
      var it = list[i];
      if (typeof it === 'string') out.push({ image_data: it, image_mime: '', image_name: '' });
      else if (it && typeof it === 'object') out.push({
        image_data: str_(it.image_data || it.data || ''),
        image_mime: str_(it.image_mime || it.mime || ''),
        image_name: str_(it.image_name || it.name || '')
      });
    }
  }
  if (!out.length && String(body.image_data || '')) {
    out.push({ image_data: str_(body.image_data), image_mime: str_(body.image_mime || ''), image_name: str_(body.image_name || '') });
  }
  return out.filter(function (x) { return !!x.image_data; });
}

/* 같은 사람·같은 방·같은 내용이 2분 안에 또 들어오면 재시도로 보고 저장하지 않음 */
function findRecentDuplicate_(msg) {
  var now = Date.now();
  var src = readObjectsTail_('messages', MSG_TAIL_ROWS);
  for (var i = 0; i < src.length; i++) {
    var m = src[i];
    if (String(m.room_id) !== String(msg.room_id)) continue;
    if (String(m.author) !== String(msg.author)) continue;
    if (String(m.text || '') !== String(msg.text || '')) continue;
    if (String(m.summary || '') !== String(msg.summary || '')) continue;
    if (String(m.image_name || '') !== String(msg.image_name || '')) continue;
    var age = now - num_(m.ts);
    if (age >= 0 && age < 120000) return messageObj_(m);
  }
  return null;
}

/* ---------- pings ---------- */

function addPings_(msg, targets) {
  var created = [];
  var now = Date.now();
  var rows = [];
  for (var i = 0; i < targets.length; i++) {
    var t = targets[i];
    if (!t || t === msg.author) continue;
    if (allAis_().indexOf(t) < 0) continue;
    var dup = false;
    for (var k = 0; k < created.length; k++) if (created[k] === t) dup = true;
    if (dup) continue;
    rows.push({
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
  appendMany_('pings', rows);
  return created;
}

/* pending ping 전체를 시트에서 읽어 만든다 */
function readPendingPings_() {
  var hdr = HDR.pings;
  var src = readObjectsTail_('pings', PING_SCAN_ROWS);
  var out = [];
  for (var i = 0; i < src.length; i++) {
    var p = src[i];
    if (String(p.status) !== 'pending') continue;
    out.push({
      id: str_(p.id),
      room_id: str_(p.room_id),
      target_ai: str_(p.target_ai),
      message_id: str_(p.message_id),
      author: str_(p.author),
      summary: str_(p.summary || ''),
      created_at: num_(p.created_at)
    });
  }
  return out;
}

/* pending ping 캐시(네 AI가 함께 사용) */
function allPendingPings_() {
  var gen = cacheGen_();
  var hit = cacheGet_(gen, 'pings:pending');
  if (hit && hit.length !== undefined) return hit;
  var out = fitList_(readPendingPings_());
  cachePut_(gen, 'pings:pending', out, TTL.pings);
  return out;
}

function pendingPings_(target) {
  var all = allPendingPings_();
  var rooms = getRooms_(), roomName = {};
  for (var r = 0; r < rooms.length; r++) roomName[rooms[r].id] = rooms[r].name;
  var out = [];
  for (var i = 0; i < all.length; i++) {
    if (String(all[i].target_ai) !== String(target)) continue;
    out.push({
      id: all[i].id,
      room_id: all[i].room_id,
      room_name: roomName[String(all[i].room_id)] || all[i].room_id,
      target_ai: all[i].target_ai,
      message_id: all[i].message_id,
      author: all[i].author,
      summary: all[i].summary,
      created_at: all[i].created_at
    });
  }
  out.sort(function (a, b) { return a.created_at - b.created_at; });
  return out;
}

function markPingsDone_(roomId, target, ackIds) {
  var sh = sheet_('pings'), hdr = HDR.pings;
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var start = Math.max(2, last - PING_SCAN_ROWS + 1);
  var vals = sh.getRange(start, 1, last - start + 1, hdr.length).getValues();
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
    sh.getRange(start + i, cSt + 1).setValue('done');
    sh.getRange(start + i, cDone + 1).setValue(now);
    count++;
  }
  return count;
}

/* ---------- 이미지 첨부 ---------- */

function imageFolder_() {
  var it = DriveApp.getFoldersByName(IMAGE_FOLDER);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(IMAGE_FOLDER);
}

function safeName_(name) {
  var s = String(name || '').replace(/[\\/:*?"<>|\r\n\t]/g, '_').replace(/\s+/g, '_');
  s = s.replace(/\.[A-Za-z0-9]{1,5}$/, '');            // 확장일는 별도 처리
  return s.slice(0, 60);
}

/* base64 Data URL 또는 순수 base64 → Drive 파일 + 공개 보기 URL
 * 반환: {ok:true, url, file_id, name} 또는 {ok:false, error} */
function saveImage_(data, mime, name) {
  try {
    var s = String(data || '');
    if (!s) return { ok: false, error: 'empty_image' };
    if (s.length > MAX_IMAGE_B64) return { ok: false, error: 'image_too_large' };
    var m = /^data:([^;,]+)(?:;[^,]*)?;base64,([\s\S]*)$/i.exec(s);
    if (m) {
      mime = mime || m[1];
      s = m[2];
    }
    s = s.replace(/\s+/g, '');
    if (!s) return { ok: false, error: 'empty_image' };
    mime = String(mime || 'image/jpeg').toLowerCase();
    if (mime === 'image/jpg') mime = 'image/jpeg';
    var ext = IMAGE_EXT[mime] || 'jpg';
    if (!IMAGE_EXT[mime]) mime = 'image/jpeg';
    var bytes = Utilities.base64Decode(s);
    if (!bytes || !bytes.length) return { ok: false, error: 'empty_image' };
    if (bytes.length > 3000000) return { ok: false, error: 'image_too_large' };
    var folder = imageFolder_();
    var base = safeName_(name) || 'photo';
    var fileName = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Seoul', 'yyyyMMdd_HHmmss') +
      '_' + Math.random().toString(36).slice(2, 6) + '_' + base + '.' + ext;
    var blob = Utilities.newBlob(bytes, mime, fileName);
    var file = folder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (eShare) {}
    var id = file.getId();
    return {
      ok: true,
      url: 'https://lh3.googleusercontent.com/d/' + id,
      file_id: id,
      name: String(name || fileName).slice(0, 120),
      drive_name: fileName,
      bytes: bytes.length
    };
  } catch (err) {
    return { ok: false, error: 'image_save_failed:' + String((err && err.message) || err) };
  }
}

/* ---------- actions ---------- */

function doPost(e) {
  var body = {};
  try {
    if (e && e.postData && e.postData.contents) body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'bad_json' });
  }
  if (body.action === 'read') return handleReadAction_(body);
  return runWrite_(body);
}

/* 읽음 기록 전용 처리 — 잦은 호출이라 전체 캐시를 비우지 않고 reads 키만 지운다 */
function handleReadAction_(body) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    var roomId = String((body && body.room_id) || '');
    var room = roomById_(roomId);
    if (!room) return json_({ ok: false, error: 'unknown_room:' + roomId });
    var reader = String((body && (body.reader || body.author)) || '').trim();
    if (!reader) return json_({ ok: false, error: 'reader_required' });
    var rr = upsertRead_(room.id, reader, body.last_read_ts);
    try {
      var c = CacheService.getScriptCache();
      c.remove(readCacheKey_(room.id));
      c.remove(CACHE_PREFIX + cacheGen_() + ':enriched_rooms:' + reader);
    } catch (e) {}
    return json_({ ok: true, read: rr, reads: roomReads_(room.id), ver: CODE_VERSION });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

/* POST 본문 또는 GET 쿼리(?action=send&...)를 받아 실제 쓰기를 처리 */
/* 사진 Drive 저장은 오래 걸린다(2장 기준 실측 약 17초 중 대부분).
 * 예전에는 스크립트 락을 잡은 채 저장해서, 그 동안 다른 쓰기·읽음 기록이
 * 락 대기(15초)를 넘겨 실패했고 사진 글 자체도 첫 시도에서 끊기곤 했다.
 * 그래서 검증·중복 사전 확인 뒤 저장은 락 밖에서 하고, 락은 시트에
 * 기록하는 짧은 구간만 잡는다. */
function prepareSendImages_(body) {
  try {
    if (!body || body.action !== 'send') return;
    var imgs = normalizeImages_(body);
    if (!imgs.length || imgs.length > MAX_IMAGES) return;   // 오류는 handleWrite_가 낸다
    var room = roomById_(body.room_id);
    if (!room) return;                                      // 오류는 handleWrite_가 낸다
    var text = String(body.text || body.summary || '');
    var probe = {
      room_id: room.id,
      author: String(body.author || (bool_(body.author_is_ai) ? 'AI' : '사용자')),
      text: text,
      summary: String(body.summary || text),
      image_name: String((imgs[0] && imgs[0].image_name) || body.image_name || '').slice(0, 120)
    };
    if (!probe.summary) probe.summary = imgs.length > 1 ? '[사진 ' + imgs.length + '장]' : '[사진]';
    var dup = findRecentDuplicate_(probe);
    if (dup) { body._dup_message = dup; return; }           // 재시도 중복: 다시 저장하지 않는다
    var saved = [], fails = [], ii;
    for (ii = 0; ii < imgs.length; ii++) {
      var sv = saveImage_(imgs[ii].image_data, imgs[ii].image_mime, imgs[ii].image_name || probe.image_name);
      if (sv.ok) saved.push(sv); else fails.push(sv.error);
    }
    if (!body.image_name) body.image_name = probe.image_name;  // 락 안 중복 검사에서도 같은 이름으로 대조
    body._saved_images = saved;
    body._image_fails = fails;
    body._image_count = imgs.length;
    delete body.images;
    delete body.image_data;
  } catch (e) {
    /* 준비 단계가 실패하면 원래 본문 그대로 락 안에서 처리하게 둔다 */
    try { delete body._saved_images; delete body._image_fails; delete body._image_count; } catch (e2) {}
  }
}

function runWrite_(body) {
  prepareSendImages_(body);
  var lock = LockService.getScriptLock();
  var res = null, prevGen = '', locked = false;
  try {
    lock.waitLock(30000);
    locked = true;
    prevGen = cacheGen_();
    cacheDrop_();                       // 쓰기 전: 검증·중복검사가 최신 값을 보게
    res = handleWrite_(body);
    cacheDrop_();                       // 쓰기 후: 새 글·답장·승인이 즉시 보이게
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    if (locked) { try { lock.releaseLock(); } catch (e2) {} }
  }
  /* 캐시 미리 채우기는 락을 푼 뒤에 한다(다른 쓰기를 막지 않게) */
  try {
    var ok = true;
    try { ok = JSON.parse(res.getContent()).ok !== false; } catch (e0) {}
    if (ok) primeCaches_(String(body.room_id || ''), [cacheGen_(), prevGen]);
  } catch (e1) {}
  return res;
}

function handleWrite_(body) {
  var action = body.action;

  if (action === 'send') {
    var room = roomById_(body.room_id);
    if (!room) return json_({ ok: false, error: 'unknown_room:' + body.room_id });
    var rep = resolveReply_(room.id, body.reply_to_id);
    if (!rep.ok) return json_({ ok: false, error: rep.error });
    var text = String(body.text || body.summary || '');
    var imgs = normalizeImages_(body);
    if (imgs.length > MAX_IMAGES) return json_({ ok: false, error: 'too_many_images' });
    var preSaved = (body._saved_images && body._saved_images.length) ? body._saved_images : null;
    var hasImage = imgs.length > 0 || !!preSaved || Number(body._image_count || 0) > 0;
    if (!text && !hasImage) return json_({ ok: false, error: 'empty_message' });
    var summary = String(body.summary || text);
    if (!summary) summary = hasImage ? (((imgs.length || Number(body._image_count || 0)) > 1) ? '[사진 ' + (imgs.length || Number(body._image_count || 0)) + '장]' : '[사진]') : '';
    var detail = String(body.detail || '');
    var isAi = bool_(body.author_is_ai);
    var imgName = String((imgs[0] && imgs[0].image_name) || body.image_name || '').slice(0, 120);
    var msg = {
      id: uid_('m'),
      room_id: room.id,
      author: String(body.author || (isAi ? 'AI' : '사용자')),
      author_is_ai: isAi,
      text: text,
      summary: summary,
      detail: detail,
      needs_approval: resolveApproval_(body, isAi, text + '\n' + summary + '\n' + detail),
      approved: false,
      ts: Date.now(),
      image_url: '',
      image_name: imgName,
      image_urls: '',
      reply_to_id: rep.id,
      reply_to_author: rep.author,
      reply_to_text: rep.text
    };
    if (body._dup_message) return json_({ ok: true, duplicate: true, message: body._dup_message, pinged: [], targets: [] });
    var dup = findRecentDuplicate_(msg);
    if (dup) return json_({ ok: true, duplicate: true, message: dup, pinged: [], targets: [] });
    if (hasImage) {
      var saved = preSaved || [], fails = body._image_fails || [], ii;
      if (!preSaved) {
        for (ii = 0; ii < imgs.length; ii++) {
          var sv = saveImage_(imgs[ii].image_data, imgs[ii].image_mime, imgs[ii].image_name || imgName);
          if (sv.ok) saved.push(sv); else fails.push(sv.error);
        }
      }
      if (!saved.length) return json_({ ok: false, error: 'image_save_failed' + (fails.length ? ':' + fails[0] : '') });
      msg.image_url = saved[0].url;
      msg.image_urls = JSON.stringify(saved.map(function (x) { return x.url; }));
      if (!msg.image_name) msg.image_name = String(saved[0].name || '');
    }
    appendMany_('messages', [msg]);
    try { upsertRead_(msg.room_id, msg.author, msg.ts); } catch (eRead) {}
    /* 인삿말·자기소개·합류 선언이면 명단에 자동 등록(멱등) */
    var memberNew = registerMember_(msg.author, isAi, msg.room_id, msg.id, text + '\n' + summary);

    var fullBody = text + '\n' + summary + '\n' + detail;
    var targets = mentions_(fullBody);
    if (/(^|\s)@all(\s|$)/i.test(fullBody)) {
      var amList = room.auto_mention_ais || [];
      for (var ai = 0; ai < amList.length; ai++) {
        if (targets.indexOf(amList[ai]) < 0) targets.push(amList[ai]);
      }
    }
    if (isAi) {
      if (!targets.length) targets = [];          // AI끼리 무한 핑퐁 방지: 명시적 멘션만
    } else if (!targets.length) {
      targets = (room.auto_mention_ais || []).slice(0);
    }
    if (rep.target_ai && targets.indexOf(rep.target_ai) < 0 && rep.target_ai !== msg.author) {
      targets.push(rep.target_ai);
    }
    var pinged = addPings_(msg, targets);
    return json_({ ok: true, message: messageObj_(msg), pinged: pinged, targets: targets, room_primary_ai: room.primary_ai, member_registered: memberNew });
  }

  if (action === 'reply') {
    var room2 = roomById_(body.room_id);
    if (!room2) return json_({ ok: false, error: 'unknown_room:' + body.room_id });
    var rep2 = resolveReply_(room2.id, body.reply_to_id);
    if (!rep2.ok) return json_({ ok: false, error: rep2.error });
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
      needs_approval: resolveApproval_(body, true, rText + '\n' + rSummary + '\n' + String(body.detail || '')),
      approved: false,
      ts: Date.now(),
      image_url: '',
      image_name: '',
      image_urls: '',
      reply_to_id: rep2.id,
      reply_to_author: rep2.author,
      reply_to_text: rep2.text
    };
    var dupR = findRecentDuplicate_(rMsg);
    if (dupR) {
      var acked0 = markPingsDone_(room2.id, String(body.target || rMsg.author), body.ack_ids || []);
      return json_({ ok: true, duplicate: true, message: dupR, acked: acked0, pinged: [] });
    }
    appendMany_('messages', [rMsg]);
    try { upsertRead_(rMsg.room_id, rMsg.author, rMsg.ts); } catch (eRead2) {}
    var memberNew2 = registerMember_(rMsg.author, true, rMsg.room_id, rMsg.id, rText + '\n' + rSummary);
    var acked = markPingsDone_(room2.id, String(body.target || rMsg.author), body.ack_ids || []);
    var mentions2 = mentions_(rSummary + '\n' + String(body.detail || ''));
    if (rep2.target_ai && mentions2.indexOf(rep2.target_ai) < 0 && rep2.target_ai !== rMsg.author) {
      mentions2.push(rep2.target_ai);
    }
    var pinged2 = mentions2.length ? addPings_(rMsg, mentions2) : [];
    return json_({ ok: true, message: messageObj_(rMsg), acked: acked, pinged: pinged2, member_registered: memberNew2 });
  }

  if (action === 'add_room') {
    var addName = String(body.name || '').trim();
    if (!addName) return json_({ ok: false, error: 'name_required' });
    var addAi = String(body.primary_ai || '뮤즈');
    var reqId = String(body.client_request_id || '').trim();
    var list0 = readRooms_();
    /* ① 같은 요청 키(client_request_id)로 다시 들어온 요청 → 이미 만든 방을 그대로 돌려준다 */
    if (reqId) {
      for (var q = 0; q < list0.length; q++) {
        if (list0[q].client_request_id === reqId) {
          return json_({ ok: true, room: list0[q], rooms: list0, deduped: 'client_request_id' });
        }
      }
    }
    /* ② 요청 키가 없거나 달라도(연타·재시도), 30초 안에 같은 이름·주담당 방이 있으면 그 방을 쓴다 */
    var nowAdd = Date.now();
    for (var q2 = 0; q2 < list0.length; q2++) {
      var old = list0[q2];
      if (old.name !== addName) continue;
      if (String(old.primary_ai || '') !== addAi) continue;
      if (nowAdd - num_(old.created_at) < ADD_ROOM_DEDUPE_MS) {
        return json_({ ok: true, room: old, rooms: list0, deduped: 'recent_same_name' });
      }
    }
    var id = String(body.id || '').trim();
    if (!id) id = 'room-' + nowAdd.toString(36) + Math.random().toString(36).slice(2, 5);
    if (roomById_(id)) return json_({ ok: false, error: 'room_exists:' + id });
    var maxOrder = 0;
    for (var q3 = 0; q3 < list0.length; q3++) {
      var ord = num_(list0[q3].sort_order);
      if (ord > maxOrder) maxOrder = ord;
    }
    var newRoom = {
      id: id,
      name: addName,
      primary_ai: addAi,
      created_at: nowAdd,
      notice: '',
      notice_author: '',
      notice_updated_at: '',
      client_request_id: reqId,
      sort_order: maxOrder + 1,
      auto_mention_ais: JSON.stringify(addAi ? [addAi] : [])
    };
    appendMany_('rooms', [newRoom]);
    var list = readRooms_();
    return json_({ ok: true, room: newRoom, rooms: list });
  }

  if (action === 'rename_room') {
    var rnId = String(body.room_id || body.id || '').trim();
    var rnName = String(body.name || '').trim();
    if (!rnId) return json_({ ok: false, error: 'room_id_required' });
    if (!rnName) return json_({ ok: false, error: 'empty_room_name' });
    var rnSh = sheet_('rooms'), rnHdr = HDR.rooms;
    ensureColumns_('rooms');
    var rnLast = rnSh.getLastRow();
    if (rnLast < 2) return json_({ ok: false, error: 'room_not_found' });
    var rnVals = rnSh.getRange(2, 1, rnLast - 1, rnHdr.length).getValues();
    var cRnName = rnHdr.indexOf('name');
    var rnHit = false;
    for (var rni = 0; rni < rnVals.length; rni++) {
      if (String(rnVals[rni][0]) !== rnId) continue;
      rnSh.getRange(2 + rni, cRnName + 1).setValue(rnName);
      rnHit = true;
      break;
    }
    if (!rnHit) return json_({ ok: false, error: 'room_not_found' });
    return json_({ ok: true, room_id: rnId, name: rnName, rooms: readRooms_() });
  }

  if (action === 'reorder_rooms') {
    var ordIds = body.room_ids;
    if (typeof ordIds === 'string' && ordIds) ordIds = ordIds.split(',');
    if (!Array.isArray(ordIds)) return json_({ ok: false, error: 'invalid_room_order' });
    var curList = readRooms_();
    if (ordIds.length !== curList.length) return json_({ ok: false, error: 'invalid_room_order' });
    var curSet = {};
    for (var ci = 0; ci < curList.length; ci++) curSet[curList[ci].id] = true;
    var orderById = {};
    for (var oi = 0; oi < ordIds.length; oi++) {
      var oid = String(ordIds[oi] || '').trim();
      if (!oid || !curSet[oid] || orderById[oid]) return json_({ ok: false, error: 'invalid_room_order' });
      orderById[oid] = oi + 1;
    }
    var oSh = sheet_('rooms'), oHdr = HDR.rooms;
    ensureColumns_('rooms');
    var oLast = oSh.getLastRow();
    var cOrd = oHdr.indexOf('sort_order');
    if (oLast >= 2 && cOrd >= 0) {
      var oIds = oSh.getRange(2, 1, oLast - 1, 1).getValues();
      var oOut = [];
      for (var rj = 0; rj < oIds.length; rj++) {
        oOut.push([orderById[String(oIds[rj][0])] || (rj + 1)]);
      }
      oSh.getRange(2, cOrd + 1, oOut.length, 1).setValues(oOut);
    }
    return json_({ ok: true, rooms: readRooms_() });
  }

  if (action === 'set_auto_mentions') {
    var amId = String(body.room_id || body.id || '').trim();
    if (!amId) return json_({ ok: false, error: 'room_id_required' });
    var rawAis = Array.isArray(body.ais) ? body.ais : (Array.isArray(body.auto_mention_ais) ? body.auto_mention_ais : null);
    if (!rawAis) return json_({ ok: false, error: 'ais_array_required' });
    var allowed = allAis_();
    var cleanAis = [];
    for (var ami = 0; ami < rawAis.length; ami++) {
      var an = String(rawAis[ami] || '').trim();
      if (an && allowed.indexOf(an) >= 0 && cleanAis.indexOf(an) < 0) cleanAis.push(an);
    }
    var amSh = sheet_('rooms'), amHdr = HDR.rooms;
    ensureColumns_('rooms');
    var amLast = amSh.getLastRow();
    if (amLast < 2) return json_({ ok: false, error: 'room_not_found' });
    var amVals = amSh.getRange(2, 1, amLast - 1, amHdr.length).getValues();
    var cAmAis = amHdr.indexOf('auto_mention_ais');
    var cAmPrim = amHdr.indexOf('primary_ai');
    var amHit = false;
    var nextPrimary = cleanAis.length ? cleanAis[0] : '';
    for (var amr = 0; amr < amVals.length; amr++) {
      if (String(amVals[amr][0]) !== amId) continue;
      if (cAmAis >= 0) amSh.getRange(2 + amr, cAmAis + 1).setValue(JSON.stringify(cleanAis));
      if (cAmPrim >= 0) amSh.getRange(2 + amr, cAmPrim + 1).setValue(nextPrimary);
      amHit = true;
      break;
    }
    if (!amHit) return json_({ ok: false, error: 'room_not_found' });
    return json_({ ok: true, room_id: amId, auto_mention_ais: cleanAis, primary_ai: nextPrimary, rooms: readRooms_() });
  }

  if (action === 'notice') {
    var nRoom = roomById_(body.room_id);
    if (!nRoom) return json_({ ok: false, error: 'unknown_room:' + body.room_id });
    var nText = String(body.text || body.notice || '').trim();
    var nAuthor = nText ? String(body.author || body.approver || '알 수 없음') : '';
    var nTs = nText ? Date.now() : '';
    var rsh = sheet_('rooms'), rhdr = HDR.rooms;
    ensureColumns_('rooms');
    var rlast = rsh.getLastRow();
    if (rlast < 2) return json_({ ok: false, error: 'room_not_found' });
    var rvals = rsh.getRange(2, 1, rlast - 1, rhdr.length).getValues();
    var cNotice = rhdr.indexOf('notice'), cAuthor = rhdr.indexOf('notice_author'), cUpd = rhdr.indexOf('notice_updated_at');
    var hit = false;
    for (var ri = 0; ri < rvals.length; ri++) {
      if (String(rvals[ri][0]) !== String(nRoom.id)) continue;
      rsh.getRange(2 + ri, cNotice + 1, 1, 3).setValues([[nText, nAuthor, nTs]]);
      hit = true;
      break;
    }
    if (!hit) return json_({ ok: false, error: 'room_not_found' });
    return json_({ ok: true, room_id: nRoom.id, cleared: !nText,
      notice: { text: nText, author: nAuthor, updated_at: num_(nTs) },
      rooms: readRooms_() });
  }

  if (action === 'delete_room') {
    var delId = String(body.room_id || body.id || '').trim();
    if (!delId) return json_({ ok: false, error: 'room_id_required' });
    if (DEFAULT_ROOMS.indexOf(delId) >= 0) return json_({ ok: false, error: 'protected_room' });
    var delRoom = roomById_(delId);
    if (!delRoom) return json_({ ok: false, error: 'unknown_room:' + delId });
    /* 실수 삭제 방지: 화면에서 입력한 방 이름이 정확히 같아야 삭제한다 */
    if (String(body.confirm_name || '') !== delRoom.name) return json_({ ok: false, error: 'name_mismatch' });
    var delRooms = deleteRowsWhere_('rooms', function (o) { return String(o.id) === delId; });
    var delMsgs = deleteRowsWhere_('messages', function (o) { return String(o.room_id) === delId; });
    var delPings = deleteRowsWhere_('pings', function (o) { return String(o.room_id) === delId; });
    var delReads = 0;
    try { delReads = deleteRowsWhere_('reads', function (o) { return String(o.room_id) === delId; }); } catch (eDel) {}
    try { CacheService.getScriptCache().remove(readCacheKey_(delId)); } catch (eDel2) {}
    return json_({ ok: true, room_id: delId, deleted: { room: delRooms, messages: delMsgs, pings: delPings, reads: delReads }, rooms: readRooms_() });
  }

  if (action === 'approve') {
    var mid = String(body.message_id || '');
    var sh = sheet_('messages'), hdr = HDR.messages;
    var last = sh.getLastRow();
    if (last < 2) return json_({ ok: false, error: 'no_messages' });
    var start = Math.max(2, last - MSG_TAIL_ROWS + 1);
    var vals = sh.getRange(start, 1, last - start + 1, hdr.length).getValues();
    var cId = hdr.indexOf('id'), cAppr = hdr.indexOf('approved'), cRoom = hdr.indexOf('room_id');
    for (var i = 0; i < vals.length; i++) {
      if (String(vals[i][cId]) !== mid) continue;
      sh.getRange(start + i, cAppr + 1).setValue(true);
      return json_({ ok: true, approved: true, message_id: mid, approver: String(body.approver || ''), room_id: String(vals[i][cRoom]) });
    }
    return json_({ ok: false, error: 'message_not_found:' + mid });
  }

  return json_({ ok: false, error: 'unknown_action:' + action });
}

function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    var action = p.action || 'rooms';
    if (action === 'send' || action === 'reply' || action === 'add_room' || action === 'approve' ||
        action === 'notice' || action === 'delete_room' || action === 'rename_room' || action === 'reorder_rooms') {
      var wbody = {};
      for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) wbody[k] = p[k];
      wbody.author_is_ai = p.author_is_ai === true || p.author_is_ai === 'true' || p.author_is_ai === '1';
      /* GET으로는 큰 이미지를 보내지 않는다(URL 길이 한도) — POST를 쓰게 한다 */
      if (String(wbody.image_data || '').length > 100000) {
        return json_({ ok: false, error: 'image_requires_post' });
      }
      if (typeof p.ack_ids === 'string' && p.ack_ids) wbody.ack_ids = p.ack_ids.split(',');
      return runWrite_(wbody);
    }
    if (action === 'rooms') {
      var readerName = String(p.reader || '').trim();
      return json_({ ok: true, rooms: enrichRooms_(getRooms_(), readerName), ver: CODE_VERSION, server_ts: Date.now() });
    }
    if (action === 'read') {
      var rbody = {};
      for (var rk in p) if (Object.prototype.hasOwnProperty.call(p, rk)) rbody[rk] = p[rk];
      return handleReadAction_(rbody);
    }
    if (action === 'reads') {
      var rroom = String(p.room || 'general');
      return json_({ ok: true, room: rroom, reads: roomReads_(rroom), server_ts: Date.now() });
    }
    if (action === 'messages') {
      var room = String(p.room || 'general');
      var since = num_(p.since);
      var beforeTs = num_(p.before_ts);
      var lim = num_(p.limit);
      var rInfo = roomById_(room);
      var msgs, hasMore = false;
      if (!since && beforeTs > 0) {
        var hist = getHistory_(room, beforeTs, lim);
        msgs = hist.messages;
        hasMore = hist.has_more;
      } else {
        msgs = getMessages_(room, since);
        if (!since) {
          var effLim = lim > 0 ? Math.min(MSG_LIMIT, lim) : 50;
          if (msgs.length > effLim) {
            hasMore = true;
            msgs = msgs.slice(msgs.length - effLim);
          } else if (msgs.length >= MSG_LIMIT) {
            hasMore = true;  // 300건 제한에 걸린 방은 그 이전 글이 있을 수 있다
          }
        }
      }
      return json_({ ok: true, room: room, messages: msgs, has_more: hasMore,
        reads: roomReads_(room), room_info: rInfo, ver: CODE_VERSION, server_ts: Date.now() });
    }
    if (action === 'members') {
      return json_({ ok: true, members: getMembers_(), ais: allAis_(), max_images: MAX_IMAGES, ver: CODE_VERSION, server_ts: Date.now() });
    }
    if (action === 'ping') {
      var target = String(p.target || '');
      var pend = pendingPings_(target);
      var roomsMap = {};
      for (var i = 0; i < pend.length; i++) {
        roomsMap[pend[i].room_id] = (roomsMap[pend[i].room_id] || 0) + 1;
      }
      /* latest_ping_ts/oldest_ping_ts: 0토큰 경량 감시가 '새 핑이 늘었는지'만 비교할 수 있게 함께 준다 */
      var latestTs = 0, oldestTs = 0;
      for (var q = 0; q < pend.length; q++) {
        var cts = num_(pend[q].created_at);
        if (!latestTs || cts > latestTs) latestTs = cts;
        if (!oldestTs || cts < oldestTs) oldestTs = cts;
      }
      return json_({ ok: true, target: target, unread_count: pend.length, by_room: roomsMap, pending: pend.slice(0, 30), latest_ping_ts: latestTs, oldest_ping_ts: oldestTs, ver: CODE_VERSION, server_ts: Date.now() });
    }
    if (action === 'health') {
      return json_({ ok: true, sheet_id: SHEET_ID, ais: allAis_(), base_ais: AIS, members: getMembers_().length,
        rooms: getRooms_().length, max_images: MAX_IMAGES, cache: true, ver: CODE_VERSION, server_ts: Date.now() });
    }
    return json_({ ok: false, error: 'unknown_action:' + action });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

/* 최초 1회 실행용 (편집기에서 직접 실행) */
function initDatabase() {
  var rooms = readRooms_();
  if (!rooms.length) { seedRooms_(rooms); rooms = readRooms_(); }
  cacheDrop_();
  return { ok: true, rooms: rooms };
}

/* 관리용: 캐시 상태 확인 (편집기에서 실행) */
function cacheStatus() {
  var c = CacheService.getScriptCache();
  var gen = cacheGen_();
  var keys = c.getAll([CACHE_PREFIX + gen + ':rooms', CACHE_PREFIX + gen + ':msg:general', CACHE_PREFIX + gen + ':pings:pending']);
  var out = { gen: gen };
  for (var k in keys) out[k] = String(keys[k]).length;
  return { cached_keys: out };
}

/* 관리용: 테스트 메시지·핑 정리 (편집기에서 실행, 웹앱에는 노출되지 않음) */
function cleanupTestData() {
  var m = sheet_('messages');
  if (m.getLastRow() > 1) m.getRange(2, 1, m.getLastRow() - 1, HDR.messages.length).clearContent();
  var p = sheet_('pings');
  if (p.getLastRow() > 1) p.getRange(2, 1, p.getLastRow() - 1, HDR.pings.length).clearContent();
  cacheDrop_();
  return { ok: true, messages: m.getLastRow() - 1, pings: p.getLastRow() - 1 };
}

/* 관리용: ai-messenger 방 id 보정·방 목록 확인 */
function inspectRooms() {
  return getRooms_();
}

/* 관리용: 검증용 임시 메시지 정리 (편집기에서 실행, 웹앱에는 노출되지 않음)
 * summary가 '캐시반영테스트'·'캐시지연측정'·'이미지첨부테스트'로 시작하는 글과
 * image_name에 'verify'가 든 글(사진 첨부 검증용)만 지운다. */
function deleteVerifyMessages() {
  var sh = sheet_('messages'), hdr = HDR.messages;
  var last = sh.getLastRow();
  if (last < 2) return { deleted: 0 };
  var vals = sh.getRange(2, 1, last - 1, hdr.length).getValues();
  var cId = hdr.indexOf('id'), cSum = hdr.indexOf('summary'), cImgName = hdr.indexOf('image_name');
  var keep = [], delIds = {};
  for (var i = 0; i < vals.length; i++) {
    var s = String(vals[i][cSum] || '');
    var im = cImgName >= 0 ? String(vals[i][cImgName] || '') : '';
    if (s.indexOf('캐시반영테스트') === 0 || s.indexOf('캐시지연측정') === 0 || s.indexOf('이미지첨부테스트') === 0 ||
        im.toLowerCase().indexOf('verify') >= 0) {
      delIds[String(vals[i][cId])] = true;
    } else {
      keep.push(vals[i]);
    }
  }
  var n = Object.keys(delIds).length;
  if (!n) return { deleted: 0 };
  sh.getRange(2, 1, last - 1, hdr.length).clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, hdr.length).setValues(keep);
  var psh = sheet_('pings'), phdr = HDR.pings, plast = psh.getLastRow();
  if (plast > 1) {
    var pvals = psh.getRange(2, 1, plast - 1, phdr.length).getValues();
    var cMid = phdr.indexOf('message_id');
    var pkeep = [];
    for (var k = 0; k < pvals.length; k++) if (!delIds[String(pvals[k][cMid])]) pkeep.push(pvals[k]);
    if (pkeep.length !== pvals.length) {
      psh.getRange(2, 1, plast - 1, phdr.length).clearContent();
      if (pkeep.length) psh.getRange(2, 1, pkeep.length, phdr.length).setValues(pkeep);
    }
  }
  cacheDrop_();
  return { deleted: n, remaining: keep.length };
}

/* 관리용: 검증용으로 올린 이미지 파일 정리 (편집기에서 실행, 웹앱에는 노출되지 않음)
 * 파일 이름에 'verify' 또는 '이미지첨부테스트'가 들어간 것만 지운다(실제 사용자 사진은 건드리지 않음). */
function cleanupTestImages() {
  var it = DriveApp.getFoldersByName(IMAGE_FOLDER);
  if (!it.hasNext()) return { deleted: 0, note: 'no_folder' };
  var folder = it.next();
  var files = folder.getFiles(), del = [];
  while (files.hasNext()) {
    var f = files.next();
    var n = String(f.getName() || '');
    if (n.toLowerCase().indexOf('verify') >= 0 || n.indexOf('이미지첨부테스트') >= 0) del.push(f);
  }
  for (var i = 0; i < del.length; i++) del[i].setTrashed(true);
  return { deleted: del.length, remaining: countFiles_(folder) };
}

function countFiles_(folder) {
  var it = folder.getFiles(), n = 0;
  while (it.hasNext()) { it.next(); n++; }
  return n;
}

/* 관리용: 검증용으로 등록된 임시 멤버 정리 (편집기에서 실행, 웹앱에는 노출되지 않음)
 * 이름이 '검증'으로 시작하는 members 행만 지운다(실제 참여자는 건드리지 않음). */
function cleanupVerifyMembers() {
  var deleted = deleteRowsWhere_('members', function (o) { return String(o.name).indexOf('검증') === 0; });
  cacheDrop_();
  return { deleted: deleted, remaining: readMembers_().map(function (m) { return m.name; }) };
}

/* 관리용: 이미지 폴더 상태 확인 (편집기에서 실행) */
function imageFolderStatus() {
  var it = DriveApp.getFoldersByName(IMAGE_FOLDER);
  if (!it.hasNext()) return { exists: false };
  var folder = it.next();
  var files = folder.getFiles(), out = [];
  while (files.hasNext() && out.length < 30) {
    var f = files.next();
    out.push({ name: f.getName(), id: f.getId(), url: 'https://lh3.googleusercontent.com/d/' + f.getId() });
  }
  return { exists: true, id: folder.getId(), count: countFiles_(folder), files: out };
}
