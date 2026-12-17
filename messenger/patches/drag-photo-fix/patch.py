#!/usr/bin/env python3
"""라이브 공용본(sw.js v18 / Code.gs v19)에 두 가지 수정만 얹는다.
1) 방 순서 드래그: 한 번 잡은 채 여러 칸 이동 + 가장자리 자동 스크롤
2) 사진 2장 이상 첫 전송 실패: 클라이언트 용량 상한+자동 재시도,
   서버는 Drive 저장을 스크립트 락 밖에서 수행
기존 기능은 제거하지 않는다."""
import pathlib, sys
base = pathlib.Path(__file__).parent

def load(p): return p.read_text(encoding="utf-8")
def save(p, s): p.write_text(s, encoding="utf-8")

def rep(s, old, new, label):
    if s.count(old) != 1:
        sys.exit(f"패치 대상 개수 이상({label}): count={s.count(old)} :: {old[:90]!r}")
    return s.replace(old, new, 1)

# ---------------- index.html ----------------
p = base / "patched" / "index.html"
s = load(base / "orig" / "index.html")

# (a) 드래그 중 터치 스크롤이 가로채지 않게
s = rep(s,
    '.roomItem.dragging{background:#2d2d30;outline:2px solid #fae100;transform:scale(1.01)}',
    '.roomItem.dragging{background:#2d2d30;outline:2px solid #fae100;transform:scale(1.01);touch-action:none}',
    "dragging css")

# (b) 드래그 본체 교체: 목표 위치를 한 번에 계산해 여러 칸 이동
old_drag = '''function startRoomDrag(row, pointerId) {
  const list = $("roomsList");
  if (!list) return;
  roomDrag = {
    row,
    origOrder: Array.from(list.querySelectorAll(".roomItem")).map(r => r.dataset.roomId)
  };
  row.classList.add("dragging");
  if (navigator.vibrate) navigator.vibrate(15);
  try { row.setPointerCapture(pointerId); } catch (e) {}
  row.onpointermove = moveRoomDrag;
  row.onpointerup = endRoomDrag;
  row.onpointercancel = endRoomDrag;
}

function moveRoomDrag(ev) {
  if (!roomDrag) return;
  const list = $("roomsList");
  const rows = Array.from(list.querySelectorAll(".roomItem"));
  for (const r of rows) {
    if (r === roomDrag.row) continue;
    const rect = r.getBoundingClientRect();
    const mid = rect.top + rect.height / 2;
    if (ev.clientY < mid && roomDrag.row.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_PRECEDING) {
      list.insertBefore(roomDrag.row, r);
      break;
    }
    if (ev.clientY > mid && roomDrag.row.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING) {
      list.insertBefore(roomDrag.row, r.nextSibling);
      break;
    }
  }
}'''
new_drag = '''function startRoomDrag(row, pointerId) {
  const list = $("roomsList");
  if (!list) return;
  roomDrag = {
    row,
    origOrder: Array.from(list.querySelectorAll(".roomItem")).map(r => r.dataset.roomId),
    lastY: null,
    scrollTimer: null
  };
  row.classList.add("dragging");
  if (navigator.vibrate) navigator.vibrate(15);
  try { row.setPointerCapture(pointerId); } catch (e) {}
  row.onpointermove = moveRoomDrag;
  row.onpointerup = endRoomDrag;
  row.onpointercancel = endRoomDrag;
  /* 목록 가장자리에 대고 있으면 자동으로 스크롤해, 손을 떼지 않고도
   * 화면 밖 방까지 한 번에 옮길 수 있게 한다. */
  roomDrag.scrollTimer = setInterval(() => {
    if (!roomDrag || roomDrag.lastY == null) return;
    const rect = list.getBoundingClientRect();
    const EDGE = 56, STEP = 14;
    let dy = 0;
    if (roomDrag.lastY < rect.top + EDGE) dy = -STEP;
    else if (roomDrag.lastY > rect.bottom - EDGE) dy = STEP;
    if (dy && list.scrollHeight > list.clientHeight) {
      list.scrollTop += dy;
      placeRoomDrag(roomDrag.lastY);
    }
  }, 30);
}

/* 포인터 위치에 맞는 자리를 한 번에 계산한다.
 * 예전 코드는 pointermove 한 번에 이웃 한 칸과만 자리를 바꿔서,
 * 빠르게 끌어 목표 지점에서 멈추면 한 칸만 이동한 것처럼 보였다. */
function placeRoomDrag(clientY) {
  if (!roomDrag) return;
  const list = $("roomsList");
  if (!list) return;
  const rows = Array.from(list.querySelectorAll(".roomItem")).filter(r => r !== roomDrag.row);
  let before = null;
  for (const r of rows) {
    const rect = r.getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) { before = r; break; }
  }
  if (before) {
    if (roomDrag.row.nextSibling !== before) list.insertBefore(roomDrag.row, before);
  } else if (list.lastElementChild !== roomDrag.row) {
    list.appendChild(roomDrag.row);
  }
}

function moveRoomDrag(ev) {
  if (!roomDrag) return;
  roomDrag.lastY = ev.clientY;
  placeRoomDrag(ev.clientY);
}

/* 드래그 중에는 화면 스크롤이 제스처를 가져가지 않게 막는다 */
document.addEventListener("touchmove", (e) => {
  if (roomDrag) e.preventDefault();
}, { passive: false });'''
s = rep(s, old_drag, new_drag, "room drag")

s = rep(s,
    '''  const { row, origOrder } = roomDrag;
  roomDrag = null;''',
    '''  const { row, origOrder } = roomDrag;
  if (roomDrag.scrollTimer) clearInterval(roomDrag.scrollTimer);
  roomDrag = null;''',
    "end drag timer")

# (c) 사진 전송 자동 재시도: 첫 시도가 일시 오류로 실패해도 사용자가
#     '전송 실패·다시'를 누르기 전에 알아서 다시 보낸다.
#     서버가 이미 저장했는데 응답만 유실된 경우에도, 같은 글·같은 첫 사진
#     이름은 서버 중복 검사가 걸러 이중 게시되지 않는다.
old_api = '''async function apiPost(body) {
  try {
    const res = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
      redirect: "follow"
    });
    const txt = await res.text();
    const data = JSON.parse(txt);
    if (data && data.ok) return data;
    return { ...data, _postFailed: true };
  } catch (e) {
    // 사진이 붙은 글은 GET으로 대신 보낼 수 없다(URL 길이 한도)
    if (body.image_data || body.images) throw new Error("사진 전송에 실패했습니다. 잠시 후 다시 시도해 주세요.");'''
new_api = '''function isTransientPostError(data) {
  const err = String((data && data.error) || "");
  return /lock|timeout|timed out|image_save_failed|service invoked too many|too many times|internal error|server error/i.test(err);
}

async function apiPost(body) {
  const hasImage = !!(body.image_data || (body.images && body.images.length));
  /* 사진 글은 본문이 크고 서버 저장(Drive)이 오래 걸려 첫 시도가
   * 일시 오류로 끊기는 일이 있었다. 최대 3회까지 자동 재시도한다. */
  const maxTry = hasImage ? 3 : 1;
  let lastErr = null;
  for (let attempt = 1; attempt <= maxTry; attempt++) {
    if (attempt > 1) await new Promise(r => setTimeout(r, attempt === 2 ? 1500 : 3500));
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(body),
        redirect: "follow"
      });
      const txt = await res.text();
      const data = JSON.parse(txt);
      if (data && data.ok) return data;
      if (attempt < maxTry && isTransientPostError(data)) { lastErr = new Error(data.error); continue; }
      return { ...data, _postFailed: true };
    } catch (e) {
      lastErr = e;
      if (attempt < maxTry) continue;
      // 사진이 붙은 글은 GET으로 대신 보낼 수 없다(URL 길이 한도)
      if (hasImage) throw new Error("사진 전송에 실패했습니다. 잠시 후 다시 시도해 주세요.");'''
s = rep(s, old_api, new_api, "apiPost retry head")

# apiPost 꼬리: GET 폴백 블록 뒤에 for 루프 닫기 추가
old_tail = '''    const res2 = await fetch(API + "?" + q.toString(), { cache: "no-store" });
    const txt2 = await res2.text();
    try { return JSON.parse(txt2); } catch (e2) { throw new Error("전송에 실패했습니다 (HTTP " + res2.status + ")"); }
  }
}'''
new_tail = '''    const res2 = await fetch(API + "?" + q.toString(), { cache: "no-store" });
    const txt2 = await res2.text();
    try { return JSON.parse(txt2); } catch (e2) { throw new Error("전송에 실패했습니다 (HTTP " + res2.status + ")"); }
    }
  }
  throw lastErr || new Error("전송에 실패했습니다");
}'''
s = rep(s, old_tail, new_tail, "apiPost retry tail")

# (d) 사진 용량 상한: 장당 base64 약 40만 자(약 300KB)를 넘으면
#     품질·크기를 단계적으로 낮춰 다시 인코딩한다. 여러 장을 한 번에
#     보낼 때 본문이 커져 첫 전송이 끊기는 것을 줄인다.
old_shrink = '''        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const g = c.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
        g.drawImage(im, 0, 0, w, h);
        const dataUrl = c.toDataURL("image/jpeg", 0.78);'''
new_shrink = '''        const c = document.createElement("canvas");
        const g = c.getContext("2d");
        const encode = (cw, ch, q) => {
          c.width = cw; c.height = ch;
          g.fillStyle = "#fff"; g.fillRect(0, 0, cw, ch);
          g.drawImage(im, 0, 0, cw, ch);
          return c.toDataURL("image/jpeg", q);
        };
        let dataUrl = encode(w, h, 0.78);
        const MAX_B64 = 400000;
        if (dataUrl.length > MAX_B64) dataUrl = encode(w, h, 0.62);
        while (dataUrl.length > MAX_B64 && w > 480 && h > 480) {
          w = Math.round(w * 0.8); h = Math.round(h * 0.8);
          dataUrl = encode(w, h, 0.62);
        }'''
s = rep(s, old_shrink, new_shrink, "shrink cap")

save(p, s)

# ---------------- sw.js ----------------
p = base / "patched" / "sw.js"
s = load(base / "orig" / "sw.js")
s = rep(s, 'const CACHE = "ai-messenger-v18";', 'const CACHE = "ai-messenger-v19";', "sw version")
save(p, s)

# ---------------- Code.gs ----------------
p = base / "patched" / "Code.gs"
s = load(base / "orig" / "Code.gs")
s = rep(s, "var CODE_VERSION = 19;", "var CODE_VERSION = 20;", "code version")

# runWrite_: 사진 Drive 저장은 락 밖에서, 락은 시트 기록 구간만 잡는다.
old_run = '''function runWrite_(body) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var prevGen = cacheGen_();
    cacheDrop_();                       // 쓰기 전: 검증·중복검사가 최신 값을 보게
    var res = handleWrite_(body);
    cacheDrop_();                       // 쓰기 후: 새 글·답장·승인이 즉시 보이게
    try {
      var ok = true;
      try { ok = JSON.parse(res.getContent()).ok !== false; } catch (e0) {}
      if (ok) primeCaches_(String(body.room_id || ''), [cacheGen_(), prevGen]);
    } catch (e1) {}
    return res;
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}'''
new_run = '''/* 사진 Drive 저장은 오래 걸린다(2장 기준 실측 약 17초 중 대부분).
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
}'''
s = rep(s, old_run, new_run, "runWrite lock scope")

# handleWrite_ send: 미리 저장한 사진 사용 + 중복 사전 확인 결과 사용
old_send_head = '''    var text = String(body.text || body.summary || '');
    var imgs = normalizeImages_(body);
    if (imgs.length > MAX_IMAGES) return json_({ ok: false, error: 'too_many_images' });
    var hasImage = imgs.length > 0;'''
new_send_head = '''    var text = String(body.text || body.summary || '');
    var imgs = normalizeImages_(body);
    if (imgs.length > MAX_IMAGES) return json_({ ok: false, error: 'too_many_images' });
    var preSaved = (body._saved_images && body._saved_images.length) ? body._saved_images : null;
    var hasImage = imgs.length > 0 || !!preSaved || Number(body._image_count || 0) > 0;'''
s = rep(s, old_send_head, new_send_head, "send presaved head")

s = rep(s,
    "    var summary = String(body.summary || text);\n    if (!summary) summary = hasImage ? (imgs.length > 1 ? '[사진 ' + imgs.length + '장]' : '[사진]') : '';",
    "    var summary = String(body.summary || text);\n    if (!summary) summary = hasImage ? (((imgs.length || Number(body._image_count || 0)) > 1) ? '[사진 ' + (imgs.length || Number(body._image_count || 0)) + '장]' : '[사진]') : '';",
    "send summary count")

old_save = '''    var dup = findRecentDuplicate_(msg);
    if (dup) return json_({ ok: true, duplicate: true, message: dup, pinged: [], targets: [] });
    if (hasImage) {
      var saved = [], fails = [], ii;
      for (ii = 0; ii < imgs.length; ii++) {
        var sv = saveImage_(imgs[ii].image_data, imgs[ii].image_mime, imgs[ii].image_name || imgName);
        if (sv.ok) saved.push(sv); else fails.push(sv.error);
      }
      if (!saved.length) return json_({ ok: false, error: 'image_save_failed' + (fails.length ? ':' + fails[0] : '') });'''
new_save = '''    if (body._dup_message) return json_({ ok: true, duplicate: true, message: body._dup_message, pinged: [], targets: [] });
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
      if (!saved.length) return json_({ ok: false, error: 'image_save_failed' + (fails.length ? ':' + fails[0] : '') });'''
s = rep(s, old_save, new_save, "send save presaved")

# 읽음 기록 락 대기도 넉넉히
s = rep(s, "    lock.waitLock(15000);\n    var roomId = String((body && body.room_id) || '');",
        "    lock.waitLock(30000);\n    var roomId = String((body && body.room_id) || '');", "read lock wait")

save(p, s)
print("patched ok")
