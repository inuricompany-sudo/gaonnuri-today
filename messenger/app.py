"""AI 메신저 MVP: 카카오톡형 웹 UI + 이벤트 라우터 + SQLite.

실행: python3 app.py  (기본 http://localhost:8765)
표준 라이브러리만 사용한다. 실제 AI API 호출은 아직 붙이지 않았고,
호출된 AI는 데모 응답을 남기며 뮤즈는 수동 큐에 쌓인다.
"""
from __future__ import annotations
import gzip, json, os, re, sqlite3, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from router import Message, Room, Router

DB = os.environ.get("AI_MESSENGER_DB", os.path.join(os.path.dirname(__file__), "messenger.db"))
AIS = ["뮤즈", "황PM", "최선임", "탄야깐", "문대리", "홍대리"]

def db():
    con = sqlite3.connect(DB); con.row_factory = sqlite3.Row
    con.executescript("""
    CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, name TEXT, primary_ai TEXT,
      notice TEXT DEFAULT '', notice_author TEXT DEFAULT '', notice_ts REAL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, room_id TEXT, author TEXT,
      author_is_ai INTEGER, text TEXT, summary TEXT, detail TEXT, ts REAL, needs_approval INTEGER DEFAULT 0,
      image TEXT);
    CREATE TABLE IF NOT EXISTS reads(message_id TEXT, reader TEXT, ts REAL,
      PRIMARY KEY(message_id, reader));
    CREATE TABLE IF NOT EXISTS members(name TEXT PRIMARY KEY, is_ai INTEGER DEFAULT 0,
      first_seen REAL DEFAULT 0, last_seen REAL DEFAULT 0, room_id TEXT DEFAULT '',
      source TEXT DEFAULT '');
    """)
    # 기본 AI 명단(AIS)은 항상 등록 상태로 둔다.
    now = time.time()
    con.executemany(
        "INSERT OR IGNORE INTO members(name,is_ai,first_seen,last_seen,source) VALUES(?,1,?,?,?)",
        [(name, now, now, "seed") for name in AIS])
    rcols={r[1] for r in con.execute('PRAGMA table_info(rooms)')}
    for col,ddl in [('notice',"TEXT DEFAULT ''"),('notice_author',"TEXT DEFAULT ''"),('notice_ts','REAL DEFAULT 0'),
                    ('created_at','REAL DEFAULT 0'),('client_request_id',"TEXT DEFAULT ''"),
                    ('sort_order','INTEGER'),('auto_mention_ais',"TEXT DEFAULT ''")]:
        if col not in rcols:
            con.execute(f'ALTER TABLE rooms ADD COLUMN {col} {ddl}')
    cols={r[1] for r in con.execute('PRAGMA table_info(messages)')}
    if 'image' not in cols:
        con.execute('ALTER TABLE messages ADD COLUMN image TEXT')
    if 'images' not in cols:
        # 여러 장 첨부: data URL 목록을 JSON으로 저장한다. image(첫 장)는
        # 기존 클라이언트 호환용으로 함께 유지한다.
        con.execute('ALTER TABLE messages ADD COLUMN images TEXT')
    for col in ('reply_to_id', 'reply_to_author', 'reply_to_text'):
        if col not in cols:
            # 특정 글 답장: 원글 id + 작성자·본문 스냅샷(원글이 안 보이는
            # 화면에서도 인용이 보이도록 함께 저장한다)
            con.execute(f"ALTER TABLE messages ADD COLUMN {col} TEXT DEFAULT ''")
    # 방 순서: sort_order가 없는 기존 방은 만들어진 순서(rowid)대로 뒤에 채운다.
    nxt = con.execute("SELECT COALESCE(MAX(sort_order),-1)+1 FROM rooms").fetchone()[0]
    for (rid,) in con.execute(
            "SELECT id FROM rooms WHERE sort_order IS NULL ORDER BY rowid").fetchall():
        con.execute("UPDATE rooms SET sort_order=? WHERE id=?", (nxt, rid)); nxt += 1
    if not con.execute("SELECT 1 FROM rooms").fetchone():
        con.executemany("INSERT INTO rooms(id,name,primary_ai,sort_order) VALUES(?,?,?,?)", [
            ("general", "가온누리 전체", "뮤즈", 0), ("ai-messenger", "AI 메신저 개발", "뮤즈", 1)])
    # 속도 개선: 방별 최신 글·증분 조회와 안읽음 계산이 전체 표를 훑지 않게 한다.
    con.executescript("""
    CREATE INDEX IF NOT EXISTS idx_messages_room_ts ON messages(room_id, ts);
    CREATE INDEX IF NOT EXISTS idx_reads_reader_message ON reads(reader, message_id);
    CREATE INDEX IF NOT EXISTS idx_rooms_sort_order ON rooms(sort_order);
    """)
    con.commit(); return con

def list_messages(con, room, since=0, limit=50, before=None):
    """방 메시지를 가볍게 돌려준다.

    - 처음 열 때는 최신 limit개만(기본 50) 받아 오래된 대화 전체를 받지 않는다.
    - 폴링 때는 since 이후 새 글만 받는다(최대 200개).
    - before를 주면 그 시각 이전 글을 최신순으로 limit개 받아 '이전 글 더보기'에 쓴다.
    - 읽음 표시는 글마다 따로 조회(N+1)하지 않고 한 번에 모아 붙인다.
    - images 목록이 있으면 옛 image 칸의 같은 data URL을 중복 전송하지 않는다.
    """
    try:
        limit = int(limit)
    except (TypeError, ValueError):
        limit = 50
    limit = max(1, min(limit, 200))
    if before is not None:
        rows = con.execute(
            "SELECT * FROM messages WHERE room_id=? AND ts<? "
            "ORDER BY ts DESC, rowid DESC LIMIT ?", (room, before, limit)).fetchall()
        rows = list(reversed(rows))
    elif since:
        rows = con.execute(
            "SELECT * FROM messages WHERE room_id=? AND ts>? "
            "ORDER BY ts, rowid LIMIT ?", (room, since, limit)).fetchall()
    else:
        rows = con.execute(
            "SELECT * FROM messages WHERE room_id=? "
            "ORDER BY ts DESC, rowid DESC LIMIT ?", (room, limit)).fetchall()
        rows = list(reversed(rows))
    out = []
    ids = []
    for r in rows:
        d = dict(r)
        try:
            d["images"] = json.loads(d.get("images") or "[]")
        except (ValueError, TypeError):
            d["images"] = []
        if not d["images"] and d.get("image"):
            d["images"] = [d["image"]]
        d.pop("image", None)  # images와 같은 사진을 두 번 보내지 않는다
        d["read_by"] = ""
        out.append(d); ids.append(d["id"])
    if ids:
        marks = ",".join("?" for _ in ids)
        readers = {}
        for mid, reader in con.execute(
                f"SELECT message_id, reader FROM reads WHERE message_id IN ({marks}) ORDER BY ts",
                ids):
            readers.setdefault(mid, []).append(reader)
        for d in out:
            d["read_by"] = ", ".join(readers.get(d["id"], []))
    return out

def create_room(con, name, primary_ai="뮤즈", client_request_id="", now=None):
    """방 생성. 중복 요청(연타·재시도)이면 새 방을 만들지 않고 기존 방을 돌려준다.

    - 같은 client_request_id 재전송: 멱등 처리로 기존 방 반환
    - 같은 이름+주담당 방이 30초 안에 이미 생성됨: 연타로 보고 기존 방 반환
    30초가 지난 뒤 같은 이름으로 다시 만드는 것은 의도된 생성으로 허용한다.
    """
    name = (name or "").strip()
    if not name:
        raise ValueError("방 이름이 비어 있습니다")
    now = time.time() if now is None else now
    client_request_id = (client_request_id or "").strip()[:100]
    if client_request_id:
        row = con.execute("SELECT id FROM rooms WHERE client_request_id=?",
                          (client_request_id,)).fetchone()
        if row:
            return {"id": row[0], "deduplicated": True}
    row = con.execute(
        "SELECT id FROM rooms WHERE name=? AND primary_ai=? AND created_at>? "
        "ORDER BY created_at DESC LIMIT 1", (name, primary_ai, now - 30)).fetchone()
    if row:
        return {"id": row[0], "deduplicated": True}
    rid = "room-" + uuid.uuid4().hex[:12]
    con.execute("INSERT INTO rooms(id,name,primary_ai,created_at,client_request_id,sort_order,"
                "auto_mention_ais) VALUES(?,?,?,?,?,"
                "(SELECT COALESCE(MAX(sort_order),-1)+1 FROM rooms),?)",
                (rid, name, primary_ai, now, client_request_id,
                 json.dumps([primary_ai] if primary_ai else [], ensure_ascii=False)))
    con.commit()
    return {"id": rid, "deduplicated": False}

PROTECTED_ROOMS = {"general"}

def delete_room(con, room_id, confirm_name=""):
    """방 삭제. 실수 방지를 위해 방 이름을 정확히 입력해야만 삭제한다.

    전체 소통방(general)은 보호 방이라 삭제할 수 없다.
    삭제 시 그 방의 메시지와 읽음 기록도 함께 지운다.
    """
    room_id = (room_id or "").strip()
    if room_id in PROTECTED_ROOMS:
        raise ValueError("전체 소통방은 삭제할 수 없습니다")
    row = con.execute("SELECT name FROM rooms WHERE id=?", (room_id,)).fetchone()
    if not row:
        raise ValueError("방을 찾을 수 없습니다")
    if (confirm_name or "").strip() != row[0]:
        raise ValueError("확인용 방 이름이 일치하지 않습니다")
    con.execute("DELETE FROM reads WHERE message_id IN (SELECT id FROM messages WHERE room_id=?)", (room_id,))
    con.execute("DELETE FROM messages WHERE room_id=?", (room_id,))
    con.execute("DELETE FROM rooms WHERE id=?", (room_id,))
    con.commit()
    return {"ok": True, "deleted": room_id}

def list_rooms(con, reader="사용자"):
    """방 목록을 사용자가 정한 순서(sort_order)대로 돌려준다.

    방 선택 화면(카카오톡 채팅 목록처럼)에서 확인하지 못한 새 글이
    있는지 바로 볼 수 있도록, 방마다 마지막 글 미리보기·시각과
    reader가 아직 읽지 않은 글 수(unread_count)를 함께 준다.
    본인이 쓴 글은 안읽음에 세지 않고, 방에 들어가 읽음 처리
    (/api/read)하면 0이 된다.
    """
    reader = (reader or "사용자").strip()[:50] or "사용자"
    rooms = []
    for r in con.execute(
            "SELECT * FROM rooms ORDER BY sort_order, created_at, rowid"):
        d = dict(r)
        d["auto_mention_ais"] = parse_auto_mentions(r)
        last = con.execute(
            "SELECT author, text, summary, ts, image, images FROM messages "
            "WHERE room_id=? ORDER BY ts DESC, rowid DESC LIMIT 1",
            (d["id"],)).fetchone()
        if last:
            preview = (last["summary"] or last["text"] or "").strip()
            if not preview and (last["image"] or last["images"]):
                preview = "사진을 보냈습니다."
            d["last_message"] = " ".join(preview.split())[:80]
            d["last_author"] = last["author"]
            d["last_ts"] = last["ts"]
        else:
            d["last_message"] = ""
            d["last_author"] = ""
            d["last_ts"] = 0
        d["unread_count"] = con.execute(
            "SELECT COUNT(*) FROM messages m WHERE m.room_id=? "
            "AND m.author<>? AND NOT EXISTS (SELECT 1 FROM reads rd "
            "WHERE rd.message_id=m.id AND rd.reader=?)",
            (d["id"], reader, reader)).fetchone()[0]
        rooms.append(d)
    return rooms

def rename_room(con, room_id, name):
    """방 이름 변경. 빈 이름·없는 방은 거부하고, 앞뒤 공백은 정리한다."""
    room_id = (room_id or "").strip()
    name = (name or "").strip()[:50]
    if not name:
        raise ValueError("방 이름이 비어 있습니다")
    if not con.execute("SELECT 1 FROM rooms WHERE id=?", (room_id,)).fetchone():
        raise ValueError("방을 찾을 수 없습니다")
    con.execute("UPDATE rooms SET name=? WHERE id=?", (name, room_id))
    con.commit()
    return {"ok": True, "id": room_id, "name": name}

def parse_auto_mentions(row):
    """rooms 행의 자동 멘션 AI 목록을 돌려준다.

    auto_mention_ais가 비어 있으면 미설정으로 보고 기존 주담당 1명을,
    JSON 목록이면 그 목록을(빈 목록=자동 호출 없음) 그대로 쓴다.
    """
    raw = row["auto_mention_ais"] if "auto_mention_ais" in row.keys() else ""
    if raw:
        try:
            parsed = json.loads(raw)
        except (ValueError, TypeError):
            parsed = None
        if isinstance(parsed, list):
            return [str(x) for x in parsed if str(x).strip()]
    return [row["primary_ai"]] if row["primary_ai"] else []

def set_auto_mentions(con, room_id, ais):
    """방에서 사람이 말할 때 자동 멘션될 AI를 여러 명 설정한다.

    명단에 등록된 AI만 허용하고 중복은 한 번만 남긴다. 빈 목록이면
    자동 호출이 없어진다. primary_ai는 첫 번째 선택으로 맞춰 기존
    화면·공용본 표시와 호환을 유지한다.
    """
    room_id = (room_id or "").strip()
    if not con.execute("SELECT 1 FROM rooms WHERE id=?", (room_id,)).fetchone():
        raise ValueError("방을 찾을 수 없습니다")
    if not isinstance(ais, list) or not all(isinstance(x, str) for x in ais):
        raise ValueError("ais는 AI 이름 목록이어야 합니다")
    known = {r[0] for r in con.execute(
        "SELECT name FROM members WHERE is_ai=1")} | set(AIS)
    picked = []
    for name in ais:
        name = name.strip()
        if name not in known:
            raise ValueError(f"명단에 없는 AI입니다: {name}")
        if name not in picked:
            picked.append(name)
    con.execute("UPDATE rooms SET auto_mention_ais=?, primary_ai=? WHERE id=?",
                (json.dumps(picked, ensure_ascii=False),
                 picked[0] if picked else "", room_id))
    con.commit()
    return {"ok": True, "id": room_id, "auto_mention_ais": picked,
            "primary_ai": picked[0] if picked else ""}

def reorder_rooms(con, room_ids):
    """방 순서를 room_ids 순서대로 저장한다.

    일부만 보내거나 중복·없는 방이 섞이면 거부한다(순서 일부만 바뀌어
    방이 사라진 것처럼 보이는 사고 방지). 전체 목록을 한 번에 받는다.
    """
    if not isinstance(room_ids, list) or not all(isinstance(x, str) for x in room_ids):
        raise ValueError("room_ids는 방 id 목록이어야 합니다")
    existing = [r["id"] for r in list_rooms(con)]
    if len(room_ids) != len(existing) or set(room_ids) != set(existing):
        raise ValueError("모든 방 id를 빠짐없이 한 번씩 보내야 합니다")
    con.executemany("UPDATE rooms SET sort_order=? WHERE id=?",
                    [(i, rid) for i, rid in enumerate(room_ids)])
    con.commit()
    return {"ok": True, "rooms": list_rooms(con)}

def move_room(con, room_id, direction):
    """방을 한 칸 앞으로(-1)/뒤로(+1) 옮긴다. 끝에서는 그대로 둔다."""
    if direction not in (-1, 1):
        raise ValueError("direction은 -1 또는 1이어야 합니다")
    ids = [r["id"] for r in list_rooms(con)]
    if room_id not in ids:
        raise ValueError("방을 찾을 수 없습니다")
    i = ids.index(room_id); j = i + direction
    if 0 <= j < len(ids):
        ids[i], ids[j] = ids[j], ids[i]
        return reorder_rooms(con, ids)
    return {"ok": True, "rooms": list_rooms(con)}

# 인삿말 판정: 문장 앞머리의 인사·자기소개·합류 선언만 인정한다.
# "인삿말을 남기면 명단에 등록해줘" 같은 기능 요청 문장이나 인사에 대한
# 논의·질문이 작성자를 명단에 올리는 오탐을 막기 위해서다.
GREETING_PATTERNS = [
    r"^(안녕하세요|안녕하십니까|안녕|반갑습니다|반가워요|처음\s*뵙겠습니다|인사드립니다|인사드려요)\b",
    r"^(hi|hello|hey)\b",
    r"^.{0,30}?(입니다|이에요|예요)[.!]?\s*(방금\s*)?(전체\s*소통방에\s*)?(합류|참여|입장)",
    r"(합류했어요|합류했습니다|합류합니다)[.!]?\s*$",
]

def is_greeting(text):
    t = (text or "").strip()
    if not t:
        return False
    return any(re.search(p, t, re.IGNORECASE) for p in GREETING_PATTERNS)

def roster(con):
    return [r[0] for r in con.execute(
        "SELECT name FROM members ORDER BY first_seen, name")]

def maybe_register_member(con, name, is_ai, text, room_id="", now=None):
    """인삿말을 남긴 작성자를 명단에 자동 등록한다.

    이미 등록된 이름이면 중복 행을 만들지 않고 last_seen만 갱신한다.
    인삿말이 아니면 아무것도 하지 않는다.
    반환: {"registered": bool, "newly_registered": bool, "roster": [...]}
    """
    name = (name or "").strip()[:50]
    if not name or not is_greeting(text):
        return {"registered": False, "newly_registered": False, "roster": roster(con)}
    now = time.time() if now is None else now
    existed = con.execute("SELECT 1 FROM members WHERE name=?", (name,)).fetchone()
    con.execute(
        "INSERT INTO members(name,is_ai,first_seen,last_seen,room_id,source) VALUES(?,?,?,?,?,?) "
        "ON CONFLICT(name) DO UPDATE SET last_seen=excluded.last_seen, "
        "is_ai=MAX(members.is_ai, excluded.is_ai)",
        (name, int(bool(is_ai)), now, now, room_id or "", "greeting"))
    con.commit()
    return {"registered": True, "newly_registered": not existed, "roster": roster(con)}

def load_router(con):
    r = Router(max_ai_turns=2)
    members = set(roster(con)) or set(AIS)
    for row in con.execute("SELECT * FROM rooms"):
        room = Room(id=row["id"], name=row["name"], primary_ai=row["primary_ai"],
                    members=members, auto_mention_ais=parse_auto_mentions(row))
        for m in con.execute("SELECT * FROM messages WHERE room_id=? ORDER BY ts", (row["id"],)):
            room.messages.append(Message(room_id=m["room_id"], author=m["author"],
                author_is_ai=bool(m["author_is_ai"]), text=m["text"], summary=m["summary"],
                detail=m["detail"], ts=m["ts"], id=m["id"],
                reply_to_id=m["reply_to_id"] or "",
                reply_to_author=m["reply_to_author"] or ""))
        r.add_room(room)
    return r

MAX_IMAGES = 10          # 한 번에 올릴 수 있는 사진 수 (카톡 앨범 전송처럼 묶어서)
MAX_IMAGE_CHARS = 7_000_000   # 장당 약 5MB (data URL 길이 기준)

def validate_images(images, image=None):
    """첨부 이미지 목록을 검증해 정규화된 리스트로 돌려준다.

    - 새 규격: images=[data:image/... , ...] (최대 10장)
    - 옛 규격: image=data:image/... 한 장도 그대로 받는다
    잘못된 형식·과다 첨부는 ValueError로 거부한다.
    """
    if images is None:
        images = [image] if image else []
    if not isinstance(images, list):
        raise ValueError("images는 이미지 목록이어야 합니다")
    images = [i for i in images if i]
    if len(images) > MAX_IMAGES:
        raise ValueError(f"사진은 한 번에 {MAX_IMAGES}장까지 올릴 수 있습니다")
    for i in images:
        if not (isinstance(i, str) and i.startswith("data:image/")
                and len(i) <= MAX_IMAGE_CHARS):
            raise ValueError("이미지는 장당 5MB 이하 data:image 형식만 가능합니다")
    return images

def resolve_reply(con, room_id, reply_to_id):
    """답장 원글을 검증해 인용 스냅샷을 돌려준다.

    - reply_to_id가 비면 일반 글: 빈 스냅샷
    - 원글이 없거나 다른 방 글이면 ValueError (엉뚱한 글 인용 방지)
    반환: {"reply_to_id", "reply_to_author", "reply_to_text"}
    """
    reply_to_id = (reply_to_id or "").strip()
    if not reply_to_id:
        return {"reply_to_id": "", "reply_to_author": "", "reply_to_text": ""}
    row = con.execute(
        "SELECT author, text, summary FROM messages WHERE id=? AND room_id=?",
        (reply_to_id, room_id)).fetchone()
    if not row:
        raise ValueError("답장할 원글을 이 방에서 찾을 수 없습니다")
    snippet = (row[2] or row[1] or "").strip().replace("\n", " ")[:200]
    return {"reply_to_id": reply_to_id, "reply_to_author": row[0],
            "reply_to_text": snippet}

def save(con, m, needs_approval=False, image=None, images=None, reply=None):
    images = validate_images(images, image)
    reply = reply or {"reply_to_id": getattr(m, "reply_to_id", ""),
                      "reply_to_author": getattr(m, "reply_to_author", ""),
                      "reply_to_text": ""}
    con.execute(
        "INSERT OR REPLACE INTO messages"
        "(id,room_id,author,author_is_ai,text,summary,detail,ts,needs_approval,image,images,"
        "reply_to_id,reply_to_author,reply_to_text)"
        " VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (m.id, m.room_id, m.author, int(m.author_is_ai), m.text, m.summary,
         m.detail, m.ts, int(needs_approval),
         images[0] if images else None,
         json.dumps(images) if images else None,
         reply["reply_to_id"], reply["reply_to_author"], reply["reply_to_text"]))
    con.commit()

MANIFEST = {
    "name": "AI 메신저", "short_name": "AI 메신저", "lang": "ko",
    "start_url": "/", "scope": "/", "display": "standalone",
    "orientation": "portrait", "background_color": "#000000", "theme_color": "#000000",
    "icons": [{"src": "/icon.svg", "sizes": "any", "type": "image/svg+xml", "purpose": "any"}],
}
ICON_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#fee500"/><path d="M96 112h320a48 48 0 0 1 48 48v176a48 48 0 0 1-48 48H208l-96 80v-80H96a48 48 0 0 1-48-48V160a48 48 0 0 1 48-48z" fill="#3b1e1e" transform="translate(0,-16) scale(.94)"/><circle cx="176" cy="256" r="28" fill="#fff"/><circle cx="256" cy="256" r="28" fill="#fff"/><circle cx="336" cy="256" r="28" fill="#fff"/></svg>"""
SERVICE_WORKER = """
const CACHE='ai-messenger-shell-v1';
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['/','/manifest.webmanifest','/icon.svg'])));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(clients.claim());});
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url);
 if(url.pathname.startsWith('/api/')) return; // 대화 데이터는 캐시하지 않는다
 e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));
});
"""

HTML = """<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#000000">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="AI 메신저">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon.svg">
<title>AI 메신저</title>
<style>
/* 카카오톡 다크 모드와 최대한 비슷하게: 검은 배경, 어두운 회색 말풍선,
   내 말풍선은 노란색, 왼쪽 원형 프로필+이름, 말풍선 옆 시간, 날짜 알약 구분선,
   상단 공지 바, 하단 둥근 입력창(+ 버튼·이모티콘·#) */
*{box-sizing:border-box}
/* 리렌더 후 스크롤 복원이 애니메이션으로 보이지 않게 smooth 금지
   (공용본 채팅창이 올라갔다 내려가는 버그의 직접 원인) */
html{scroll-behavior:auto}
body{margin:0;font-family:-apple-system,"Malgun Gothic",system-ui,sans-serif;background:#000;color:#f2f2f2}
header{display:flex;align-items:center;gap:8px;background:#000;padding:12px 14px;position:sticky;top:0;z-index:5}
header .back{font-size:22px;color:#fff}
header h1{font-size:18px;margin:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
header h1 small{font-size:13px;color:#9a9a9a;font-weight:400}
header button{border:0;background:none;color:#fff;font-size:20px;cursor:pointer;padding:4px 6px}
#rooms{display:flex;gap:8px;padding:8px 12px;overflow-x:auto;background:#000}
#rooms button{border:0;border-radius:18px;padding:8px 14px;background:#262626;color:#ddd;cursor:pointer;white-space:nowrap;font-size:14px}
#rooms button.on{background:#fee500;color:#191919;font-weight:700}
.badge{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;
 padding:0 6px;border-radius:10px;background:#ff3b30;color:#fff;font-size:12px;font-weight:700;
 vertical-align:middle}
#rooms .badge{margin-left:6px}
/* 방 선택 화면: 카카오톡 채팅 목록처럼 방마다 마지막 글·시각을 보여주고,
   확인하지 못한 새 글 수는 빨간 배지로 표시한다 */
#roomlist{display:none;position:fixed;inset:0;background:#000;z-index:15;overflow-y:auto;
 padding:14px 12px calc(20px + env(safe-area-inset-bottom))}
#roomlist .listhead{display:flex;align-items:center;margin:4px 4px 14px}
#roomlist .listhead h2{flex:1;font-size:20px;margin:0}
#roomlist .listhead button{border:0;background:none;color:#fff;font-size:24px;cursor:pointer}
.roomrow{display:flex;gap:12px;align-items:center;width:100%;text-align:left;border:1px solid transparent;
 background:#1c1c1c;color:#f2f2f2;border-radius:18px;padding:14px;margin-bottom:10px;cursor:pointer}
.roomrow.on{background:#2a2405;border-color:#8a7500}
.roomrow .avatar{width:50px;height:50px;border-radius:38%;font-size:19px}
.roomrow .main{flex:1;min-width:0}
.roomrow .rname{display:block;font-size:16px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.roomrow .rname small{font-size:12px;color:#9a9a9a;font-weight:400;margin-left:6px}
.roomrow .preview{font-size:14px;color:#a8a8a8;margin-top:4px;line-height:1.35;
 display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.roomrow .side{display:flex;flex-direction:column;align-items:flex-end;gap:7px;flex:none}
.roomrow .rtime{font-size:12px;color:#9a9a9a;white-space:nowrap}
.roomrow .check{color:#fee500;font-weight:700}
.roomrow .preview b{color:#d8d8d8;font-weight:600}
/* 방 순서 이동: 방을 길게 누르면 순서 이동 상태가 되고, 그 상태로
   위아래로 드래그한다. 짧게 누르면 방 입장, 길게 누르기 전 손가락이
   움직이면 목록 스크롤로 본다(터치 UI 우선, 별도 손잡이 없음) */
.roomrow{touch-action:pan-y;user-select:none;-webkit-user-select:none;
 -webkit-touch-callout:none}
.roomrow.dragging{border-color:#fee500;background:#2a2405;opacity:.92;touch-action:none;
 box-shadow:0 8px 24px #000c;position:relative;z-index:2;transform:scale(1.02)}
#roomlist .draghint{color:#888;font-size:13px;margin:-6px 4px 12px}
#newroombtn{width:100%;border:0;border-radius:18px;background:#fee500;color:#191919;
 font-size:17px;font-weight:700;padding:17px;cursor:pointer;margin-top:6px}
#notice{display:none;margin:8px 12px;padding:13px 16px;background:#262626;border-radius:16px;font-size:15px}
#notice b{color:#7db4ff}
#notice button{border:0;background:#3a3a3a;color:#eee;border-radius:12px;padding:5px 10px;cursor:pointer;margin-left:8px;font-size:12px}
#roster{margin:0 12px 4px;padding:8px 14px;background:#1a1a1a;border-radius:14px;font-size:13px;color:#aaa}
#search{display:none;margin:0 12px 6px;padding:11px 16px;border:0;border-radius:22px;width:calc(100% - 24px);background:#262626;color:#fff;font-size:15px}
#drawer{display:none;margin:8px 12px;padding:16px;background:#1c1c1c;border-radius:18px}
#drawer h2{font-size:15px;margin:0 0 12px}
#drawer .person{display:flex;align-items:center;gap:12px;padding:8px 0;font-size:16px}
#settings{display:none;margin:8px 12px;padding:14px 16px;background:#1c1c1c;border-radius:18px;font-size:14px}
#chat{padding:10px 12px 16px;display:flex;flex-direction:column;gap:4px;min-height:50vh}
.date{align-self:center;background:#262626;color:#ccc;border-radius:16px;padding:6px 16px;font-size:13px;margin:14px 0 10px}
.row{display:flex;gap:8px;margin-top:10px;align-items:flex-start}
.row.grouped{margin-top:3px}
.row.me{flex-direction:row-reverse}
.avatar{width:42px;height:42px;border-radius:38%;background:#3d4a5a;color:#fff;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:700;flex:none}
.avatar.spacer{background:none}
.body{max-width:72%;display:flex;flex-direction:column}
.name{font-size:13px;color:#bbb;margin:2px 0 4px 2px}
.bubblewrap{display:flex;align-items:flex-end;gap:5px}
.me .bubblewrap{flex-direction:row-reverse}
.msg{background:#2e2e2e;color:#f5f5f5;border-radius:18px;border-top-left-radius:4px;padding:10px 13px;font-size:16px;line-height:1.45;word-break:break-word;white-space:pre-wrap;
 /* 말풍선을 길게 누르면 답장·복사·안읽은 사람 메뉴가 뜬다.
    길게 누르는 동안 글자 선택·iOS 콜아웃이 먼저 뜨지 않게 막는다 */
 user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:pan-y}
.msg.pressing{filter:brightness(1.35)}
.me .msg{background:#fee500;color:#191919;border-radius:18px;border-top-right-radius:4px}
.msg .clamp{display:-webkit-box;-webkit-line-clamp:8;-webkit-box-orient:vertical;overflow:hidden}
.msg .morebtn{display:block;margin-top:6px;border:0;background:none;padding:0;color:#7db4ff;font-size:13px;cursor:pointer}
.me .msg .morebtn{color:#555}
.msg.pending{opacity:.65}
.sendstate{font-size:11px;color:#8a8a8a;margin-top:3px}
.sendstate.failed{color:#ff7b72}
.meta{display:flex;flex-direction:column;align-items:flex-start;font-size:11px;color:#8a8a8a;white-space:nowrap;padding-bottom:2px}
.me .meta{align-items:flex-end}
.meta .unread{color:#fee500;font-weight:700;font-size:12px}
.readby{font-size:11px;color:#777;margin-top:3px}
.approve{color:#ff7b72;font-weight:700;font-size:12px;margin-top:4px}
.empty{align-self:center;color:#999;background:#1c1c1c;border-radius:16px;padding:10px 16px;margin-top:30px}
.album{display:grid;gap:3px;margin-top:6px}
.album.n1{grid-template-columns:1fr}
.album.n2{grid-template-columns:1fr 1fr}
.album.n3,.album.nmany{grid-template-columns:1fr 1fr 1fr}
.album img{width:100%;height:100%;max-height:260px;object-fit:cover;border-radius:12px;display:block;cursor:pointer}
.album.n1 img{max-height:340px}
#preview{display:none;padding:10px 14px;background:#000}
#preview .thumbs{display:flex;gap:8px;overflow-x:auto}
#preview .thumb{position:relative;flex:none}
#preview .thumb img{width:76px;height:76px;object-fit:cover;border-radius:12px;display:block}
#preview .thumb button{position:absolute;top:-6px;right:-6px;width:22px;height:22px;border:0;border-radius:50%;background:#fee500;color:#191919;font-weight:700;cursor:pointer}
#preview .count{font-size:13px;color:#aaa;margin-bottom:8px}
form{display:flex;align-items:center;gap:6px;padding:8px 10px calc(8px + env(safe-area-inset-bottom));background:#000;position:sticky;bottom:0}
.inputpill{flex:1;display:flex;align-items:center;gap:2px;background:#1f1f1f;border-radius:28px;padding:4px 6px 4px 4px}
.inputpill input{flex:1;background:none;border:0;color:#fff;font-size:16px;padding:10px 6px;outline:none;min-width:0}
.iconbtn{width:38px;height:38px;border:0;border-radius:50%;background:#2e2e2e;color:#fff;font-size:19px;cursor:pointer;flex:none}
.iconbtn.plain{background:none;color:#bbb}
#sendbtn{width:42px;height:42px;border:0;border-radius:50%;background:#fee500;color:#191919;font-size:18px;font-weight:700;cursor:pointer;flex:none}
.quote{border-left:3px solid #7db4ff;background:#00000033;border-radius:8px;padding:6px 9px;margin-bottom:6px;font-size:13px;cursor:pointer}
.quote b{display:block;font-size:12px;color:#7db4ff;margin-bottom:2px}
.me .quote{border-left-color:#8a6d00}
.me .quote b{color:#6b5500}
.row.highlight .msg{outline:2px solid #fee500}
/* 말풍선 길게 누르기 메뉴: 화면 아래에서 올라오는 시트 */
#msgmenu{display:none;position:fixed;inset:0;background:#000a;z-index:30;
 align-items:flex-end;justify-content:center}
#msgmenu .sheet{width:min(520px,100%);background:#1f1f1f;border-radius:22px 22px 0 0;
 padding:10px 14px calc(16px + env(safe-area-inset-bottom))}
#msgmenu .sheet .preview{color:#aaa;font-size:14px;padding:8px 6px 12px;
 white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#msgmenu .sheet button{display:block;width:100%;text-align:left;border:0;background:none;
 color:#fff;font-size:17px;padding:15px 6px;cursor:pointer;border-top:1px solid #333}
#msgmenu .sheet .unreadbox{border-top:1px solid #333;padding:13px 6px 4px;font-size:15px;color:#ddd}
#msgmenu .sheet .unreadbox b{color:#fee500}
#msgmenu .sheet .unreadbox .names{color:#aaa;margin-top:5px;line-height:1.5;word-break:break-word}
#toast{display:none;position:fixed;left:50%;bottom:96px;transform:translateX(-50%);
 background:#333;color:#fff;border-radius:18px;padding:10px 18px;font-size:15px;z-index:40}
#replybar{display:none;align-items:center;gap:8px;margin:0 12px;padding:9px 12px;background:#262626;border-left:3px solid #7db4ff;border-radius:12px;font-size:14px}
#replybar .txt{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#ccc}
#replybar button{border:0;background:#3a3a3a;color:#eee;border-radius:50%;width:26px;height:26px;cursor:pointer;flex:none}
#viewer{display:none;position:fixed;inset:0;background:#000e;z-index:20;align-items:center;justify-content:center}
#viewer img{max-width:96vw;max-height:92vh;border-radius:10px}
</style></head><body>
<header><span class="back">←</span><h1 id="title">AI 메신저</h1>
<button type="button" onclick="openRoomList()" title="방 목록" style="font-size:15px">방 목록 <span id="totalUnread" class="badge" style="display:none"></span></button>
<button type="button" onclick="toggleSearch()" title="검색">🔍</button>
<button type="button" onclick="toggleDrawer()" title="대화상대">☰</button>
<button type="button" onclick="toggleSettings()" title="방 설정" style="font-size:15px">⚙ 방 설정</button></header>
<div id="rooms"></div><div id="notice"></div><div id="roster">명단 불러오는 중…</div>
<div id="roomlist"><div class="listhead"><h2>방 목록</h2>
<button type="button" onclick="closeRoomList()" title="닫기">×</button></div>
<div class="draghint">방을 길게 누르면 순서 이동 상태가 됩니다. 그 상태로 위아래로 드래그해 옮기고 놓으면 저장됩니다. 각 방 아래에는 마지막 댓글이 보입니다.</div>
<div id="roomrows"></div>
<button type="button" id="newroombtn" onclick="addRoom()">+ 새 방 만들기</button></div>
<input id="search" placeholder="이 방에서 검색" oninput="debounceSearch()">
<div id="drawer"><h2 id="drawerTitle">대화상대</h2><div id="people"></div></div>
<div id="settings"><b>방 설정</b><div id="settingsRoom" style="margin:6px 0;color:#aaa"></div>
<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
<button type="button" onclick="renameRoom()" style="border:0;background:#3a3a3a;color:#eee;border-radius:14px;padding:8px 14px;cursor:pointer">✏️ 방 이름 변경</button>
<button type="button" onclick="moveRoom(-1)" style="border:0;background:#3a3a3a;color:#eee;border-radius:14px;padding:8px 14px;cursor:pointer">◀ 앞으로</button>
<button type="button" onclick="moveRoom(1)" style="border:0;background:#3a3a3a;color:#eee;border-radius:14px;padding:8px 14px;cursor:pointer">뒤로 ▶</button>
</div>
<small style="color:#888">방 순서는 방 목록 화면에서 방을 길게 눌러 드래그해도 바꿀 수 있고, 위쪽 방 버튼 순서에 바로 반영됩니다.</small>
<div style="margin-top:14px;padding-top:12px;border-top:1px solid #333">
<b>자동 멘션 AI</b>
<div style="color:#aaa;margin:4px 0">이 방에서 말하면 자동으로 호출될 AI입니다. 여러 명을 함께 고를 수 있고, 모두 끄면 직접 멘션할 때만 호출됩니다.</div>
<div id="autoMentions" style="display:flex;gap:8px;flex-wrap:wrap"></div></div>
<div style="margin-top:14px;padding-top:12px;border-top:1px solid #333">
<button type="button" onclick="deleteRoom()" style="border:1px solid #d33;background:none;color:#ff7b72;border-radius:14px;padding:8px 14px;cursor:pointer">이 방 삭제</button>
<small style="color:#888"> 삭제하면 대화 기록도 함께 지워지며 되돌릴 수 없습니다.</small></div></div>
<div id="chat"></div>
<div id="preview"><div class="count" id="pcount"></div><div class="thumbs" id="thumbs"></div></div>
<div id="replybar"><div class="txt" id="replytxt"></div><button type="button" onclick="cancelReply()" title="답장 취소">×</button></div>
<form id="f"><div class="inputpill">
<button type="button" class="iconbtn" onclick="document.getElementById('gallery').click()" title="사진 여러 장 올리기">+</button>
<input type="file" id="gallery" accept="image/*" multiple hidden>
<input type="file" id="camera" accept="image/*" capture="environment" hidden>
<input id="t" placeholder="메시지 입력" autocomplete="off">
<button type="button" class="iconbtn plain" onclick="document.getElementById('camera').click()" title="카메라로 촬영">📷</button>
<button type="button" class="iconbtn plain" onclick="addEmoji()" title="이모티콘">☺</button>
<button type="button" class="iconbtn plain" title="샵검색">#</button>
</div><button id="sendbtn" title="전송">↑</button></form>
<div id="msgmenu" onclick="if(event.target===this)closeMsgMenu()"><div class="sheet" id="msgmenuSheet"></div></div>
<div id="toast"></div>
<div id="viewer" onclick="this.style.display='none'"><img id="vimg" alt="확대 이미지"></div>
<script>
let room='general';
let loadSeq=0;
let rosterNames=[];
let aiNames=[];
// 전송·수신 딜레이 대책: 방별 메시지 캐시 + 증분(since) 조회.
// 매 폴링마다 전체 대화를 다시 받지 않고, 마지막으로 본 시각 이후 글만 받는다.
const msgCache={};   // room_id -> [message, ...] (전송 중 임시 글 포함)
const lastTs={};     // room_id -> 서버에서 확인한 마지막 메시지 ts
let metaLoadedAt=0;  // 명단을 마지막으로 받은 시각(ms)
let roomsLoadedAt=0; // 방 목록(안읽음 수 포함)을 마지막으로 받은 시각(ms)
let roomsCache=[];   // 마지막으로 받은 방 목록 — 방 선택 화면·배지 표시용
let roomDrag=null;   // 방을 길게 눌러 순서 이동 중일 때의 상태 {row, origOrder}
const LONG_PRESS_MS=500;  // 이 시간 이상 누르고 있으면 길게 누르기로 본다
let suppressNextClick=false;  // 길게 누르기 뒤 따라오는 클릭(방 입장·사진 열기 등)을 한 번만 막는다
document.addEventListener('click',ev=>{
 if(suppressNextClick){suppressNextClick=false;ev.preventDefault();ev.stopPropagation();}
},true);
// 순서 이동 중에는 화면 스크롤이 드래그를 가로채지 않게 막는다
document.addEventListener('touchmove',ev=>{if(roomDrag)ev.preventDefault();},{passive:false});
let loadInFlight=false;
const olderState={}; // room_id -> {hasOlder, loading} 이전 글 더보기 상태
let forceScrollBottom=false; // 방 전환 직후에는 캐시 대화의 맨 아래부터 보여준다
// 새로고침·재방문 때도 방 전환이 즉시 되도록 캐시를 localStorage에 남긴다.
// 방마다 최근 30개만 저장하고, 용량이 넘치면 사진(data URL)을 빼고 다시 저장한다.
const CACHE_KEY='ai-messenger-cache-v1';
let persistTimer=null;
function persistCache(){
 clearTimeout(persistTimer);
 persistTimer=setTimeout(()=>{
  const build=keepImages=>JSON.stringify({rooms:roomsCache,roomsLoadedAt,
   roster:rosterNames,metaLoadedAt,lastTs,
   msgs:Object.fromEntries(Object.entries(msgCache).map(([id,ms])=>[id,
    ms.filter(m=>!m.pending&&!m.failed).slice(-30).map(m=>keepImages?m:
     {...m,images:(m.images||[]).filter(u=>typeof u==='string'&&u.startsWith('https://'))})]))});
  try{localStorage.setItem(CACHE_KEY,build(true));}
  catch(e){try{localStorage.setItem(CACHE_KEY,build(false));}catch(e2){}}
 },300);
}
function restoreCache(){
 try{
  const c=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');
  if(!c||typeof c!=='object')return;
  if(Array.isArray(c.rooms))roomsCache=c.rooms;
  if(typeof c.roomsLoadedAt==='number')roomsLoadedAt=c.roomsLoadedAt;
  if(Array.isArray(c.roster))rosterNames=c.roster;
  if(typeof c.metaLoadedAt==='number')metaLoadedAt=c.metaLoadedAt;
  if(c.lastTs&&typeof c.lastTs==='object')Object.assign(lastTs,c.lastTs);
  if(c.msgs&&typeof c.msgs==='object')
   for(const [id,ms] of Object.entries(c.msgs))if(Array.isArray(ms))msgCache[id]=ms;
 }catch(e){}
}
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const AV_COLORS=['#3d4a5a','#5a3d4a','#3d5a44','#5a4d3d','#443d5a','#3d5a5a'];
const avColor=n=>AV_COLORS[[...String(n)].reduce((a,c)=>a+c.charCodeAt(0),0)%AV_COLORS.length];
const avatar=n=>`<div class="avatar" style="background:${avColor(n)}">${esc(String(n||'?').slice(0,1))}</div>`;
function fmtTime(ts){const d=new Date(ts*1000);let h=d.getHours();const ap=h<12?'오전':'오후';h=h%12||12;
 return ap+' '+h+':'+String(d.getMinutes()).padStart(2,'0');}
function fmtDate(ts){const d=new Date(ts*1000);const days=['일요일','월요일','화요일','수요일','목요일','금요일','토요일'];
 return d.getFullYear()+'년 '+(d.getMonth()+1)+'월 '+d.getDate()+'일 '+days[d.getDay()]+' ›';}
const dayKey=ts=>new Date(ts*1000).toDateString();
const minuteKey=ts=>Math.floor(ts/60);
function fmtRoomTime(ts){
 // 카카오톡 채팅 목록처럼: 오늘은 시각, 어제는 '어제', 그 전은 날짜
 if(!ts)return '';
 const d=new Date(ts*1000),now=new Date();
 const day=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime();
 const diff=Math.round((day(now)-day(d))/86400000);
 if(diff===0)return fmtTime(ts);
 if(diff===1)return '어제';
 if(d.getFullYear()===now.getFullYear())return (d.getMonth()+1)+'월 '+d.getDate()+'일';
 return d.getFullYear()+'.'+(d.getMonth()+1)+'.'+d.getDate();
}
const autoLabel=r=>{const a=(r&&r.auto_mention_ais)||(r&&r.primary_ai?[r.primary_ai]:[]);
 return a.length?a.join('·'):'없음';};
const badgeHtml=n=>n?`<span class="badge">${n>999?'999+':n}</span>`:'';
function renderRooms(){
 // 방 선택 화면 + 위쪽 방 버튼 + '방 목록' 전체 배지를 한 번에 그린다.
 // 지금 보고 있는 방은 읽는 중이므로 안읽음 수를 표시하지 않는다.
 const unreadOf=r=>r.id===room?0:(r.unread_count||0);
 document.getElementById('rooms').innerHTML=roomsCache.map(r=>
  `<button class="${r.id===room?'on':''}" data-room-id="${esc(r.id)}" onclick="switchRoom(this.dataset.roomId)">${esc(r.name)} · 자동 멘션 ${esc(autoLabel(r))}${badgeHtml(unreadOf(r))}</button>`).join('')
  +`<button onclick="addRoom()">+ 방 추가</button>`;
 // 드래그 중에는 목록을 다시 그리지 않는다(잡은 행이 사라져 드래그가 끊김)
 if(!roomDrag)document.getElementById('roomrows').innerHTML=roomsCache.map(r=>{
  const unread=unreadOf(r);
  // 마지막 댓글: 작성자와 내용을 함께 보여줘 방에 들어가지 않아도 확인할 수 있게
  const preview=r.last_message
   ?`<b>${esc(r.last_author||'')}</b>${r.last_author?': ':''}${esc(r.last_message)}`
   :'아직 대화가 없습니다.';
  return `<button type="button" class="roomrow ${r.id===room?'on':''}" data-room-id="${esc(r.id)}" onclick="switchRoom(this.dataset.roomId)" onpointerdown="startRoomLongPress(event,this)" oncontextmenu="return false">`
   +avatar(r.name)
   +`<span class="main"><span class="rname">${esc(r.name)}<small>자동 멘션 ${esc(autoLabel(r))}</small></span>`
   +`<span class="preview" title="${esc((r.last_author?r.last_author+': ':'')+(r.last_message||''))}">${preview}</span></span>`
   +`<span class="side"><span class="rtime">${fmtRoomTime(r.last_ts)}</span>`
   +(r.id===room?'<span class="check">✓</span>':badgeHtml(unread))
   +`</span></button>`;
 }).join('')||'<div class="empty">아직 방이 없습니다.</div>';
 const total=roomsCache.reduce((a,r)=>a+unreadOf(r),0);
 const tb=document.getElementById('totalUnread');
 tb.style.display=total?'inline-flex':'none';
 tb.textContent=total>999?'999+':total;
}
function openRoomList(){
 document.getElementById('roomlist').style.display='block';
 renderRooms();       // 캐시로 즉시 보여주고
 load(false,false);   // 방 목록은 30초 주기로만 뒤이어 갱신한다(열 때마다 기다리지 않음)
}
function closeRoomList(){document.getElementById('roomlist').style.display='none';}
// 방 순서 이동: 방을 길게 누르면(LONG_PRESS_MS) 순서 이동 상태가 되고,
// 그 상태로 위아래로 드래그하면 행이 실시간으로 자리를 바꾸며, 놓으면
// 전체 순서를 한 번에 서버에 저장한다(/api/reorder-rooms).
// 길게 누르기 전에 손가락이 움직이면 목록 스크롤로 보고 취소하고,
// 짧게 누르면 평소대로 방에 들어간다. 마우스·터치 모두 Pointer Events.
function startRoomLongPress(ev,row){
 if(roomDrag||(ev.pointerType==='mouse'&&ev.button!==0))return;
 const startX=ev.clientX,startY=ev.clientY,pointerId=ev.pointerId;
 let timer=setTimeout(()=>{timer=null;startRoomDrag(row,pointerId);},LONG_PRESS_MS);
 const cancel=()=>{if(timer){clearTimeout(timer);timer=null;}
  row.onpointermove=row.onpointerup=row.onpointercancel=null;};
 row.onpointermove=e=>{
  if(Math.hypot(e.clientX-startX,e.clientY-startY)>10)cancel();
 };
 row.onpointerup=cancel;
 row.onpointercancel=cancel;
}
function startRoomDrag(row,pointerId){
 roomDrag={row,origOrder:[...document.querySelectorAll('#roomrows .roomrow')]
  .map(r=>r.dataset.roomId)};
 row.classList.add('dragging');
 if(navigator.vibrate)navigator.vibrate(15);  // 순서 이동 상태가 됐음을 손끝으로 알린다
 try{row.setPointerCapture(pointerId);}catch(e){}
 row.onpointermove=moveRoomDrag;
 row.onpointerup=endRoomDrag;
 row.onpointercancel=endRoomDrag;
}
function moveRoomDrag(ev){
 if(!roomDrag)return;
 ev.preventDefault();
 const box=document.getElementById('roomrows');
 const others=[...box.querySelectorAll('.roomrow:not(.dragging)')];
 const before=others.find(r=>{
  const rect=r.getBoundingClientRect();
  return ev.clientY<rect.top+rect.height/2;
 });
 if(before)box.insertBefore(roomDrag.row,before);
 else box.appendChild(roomDrag.row);
}
async function endRoomDrag(ev){
 if(!roomDrag)return;
 const {row,origOrder}=roomDrag;
 roomDrag=null;
 row.classList.remove('dragging');
 row.onpointermove=row.onpointerup=row.onpointercancel=null;
 suppressNextClick=true;  // 놓은 뒤 따라오는 클릭으로 방에 들어가지 않게
 const order=[...document.querySelectorAll('#roomrows .roomrow')]
  .map(r=>r.dataset.roomId);
 if(order.join()===origOrder.join())return;  // 제자리면 저장하지 않음
 // 화면 순서를 먼저 반영하고 서버 저장이 실패하면 서버 순서로 되돌린다
 roomsCache.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
 roomOrder=order.slice();
 renderRooms();
 try{
  const r=await(await fetch('/api/reorder-rooms',{method:'POST',
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({room_ids:order})})).json();
  if(r.error)throw new Error(r.error);
 }catch(e){alert('방 순서 저장에 실패했습니다: '+e.message);load(true);}
}
function renderRoomHeader(){
 // 캐시된 방 정보로 제목·공지를 네트워크 없이 즉시 바꾼다.
 const cur=roomsCache.find(r=>r.id===room);
 currentRoomName=cur?cur.name:'';
 document.getElementById('title').innerHTML=esc(currentRoomName||'AI 메신저')
  +(cur?` <small>자동 멘션 ${esc(autoLabel(cur))}</small>`:'');
 const nb=document.getElementById('notice');
 nb.style.display='block';
 nb.innerHTML=(cur&&cur.notice?`<b>📢</b> ${esc(cur.notice)} <small>(${esc(cur.notice_author||'')})</small>`:'<b>📢 공지</b> 아직 등록된 공지가 없습니다.')
  +` <button type="button" onclick="setNotice()">공지 등록/수정</button>`;
}
function switchRoom(id){
 closeRoomList();
 if(room===id){renderRooms();return;}
 room=id;cancelReply();
 // 들어간 방은 바로 읽음 처리되므로 배지를 먼저 지워 화면이 어긋나지 않게 한다
 const entered=roomsCache.find(r=>r.id===id);
 if(entered)entered.unread_count=0;
 // ① 메모리·localStorage 캐시로 즉시 화면 전환(rooms 응답을 기다리지 않음)
 forceScrollBottom=true;lastRenderSig='';
 renderRooms();renderRoomHeader();renderMessages();persistCache();
 // ② 백그라운드에서는 since 증분만 조회하고, rooms·명단은 주기가 됐을 때만 갱신
 load(false,false,true);
}
// 특정 글 답장: 말풍선을 길게 눌러 뜨는 메뉴에서 '답장'을 고르면
// 입력창 위에 원글이 뜨고, 전송하면 reply_to_id가 함께 저장돼
// 말풍선 안에 인용으로 표시된다. 답장 전용 버튼은 두지 않는다.
let replyTarget=null;  // {id, author, text}
function setReply(mid){
 const m=(msgCache[room]||[]).find(x=>x.id===mid);
 if(!m||m.pending)return;
 replyTarget={id:m.id,author:m.author,text:(m.summary||m.text||'').replace(/\\n/g,' ').slice(0,120)};
 const bar=document.getElementById('replybar');
 bar.style.display='flex';
 document.getElementById('replytxt').textContent='↩ '+replyTarget.author+'님에게 답장: '+replyTarget.text;
 document.getElementById('t').focus();
}
function cancelReply(){replyTarget=null;
 const bar=document.getElementById('replybar');if(bar)bar.style.display='none';}
// 말풍선 길게 누르기: 일정 시간 이상 누르고 있으면 답장·복사·안읽은
// 사람 메뉴가 아래에서 올라온다. 누르기 전에 손가락이 움직이면
// 스크롤로 보고 취소한다. 데스크톱에서는 우클릭으로도 같은 메뉴가 뜬다.
function startMsgLongPress(ev,el){
 if(ev.pointerType==='mouse'&&ev.button!==0)return;
 const startX=ev.clientX,startY=ev.clientY;
 el.classList.add('pressing');
 let timer=setTimeout(()=>{timer=null;el.classList.remove('pressing');
  suppressNextClick=true;
  if(navigator.vibrate)navigator.vibrate(15);
  openMsgMenu(el);},LONG_PRESS_MS);
 const cancel=()=>{if(timer){clearTimeout(timer);timer=null;}
  el.classList.remove('pressing');
  el.onpointermove=el.onpointerup=el.onpointercancel=null;};
 el.onpointermove=e=>{
  if(Math.hypot(e.clientX-startX,e.clientY-startY)>10)cancel();
 };
 el.onpointerup=cancel;
 el.onpointercancel=cancel;
}
function unreadNames(m){
 // 명단에서 작성자와 읽은 사람을 뺀 나머지가 안읽은 사람이다.
 const readers=(m.read_by||'').split(', ').filter(Boolean);
 return rosterNames.filter(n=>n!==m.author&&!readers.includes(n));
}
function openMsgMenu(el){
 const row=el.closest('.row');if(!row)return;
 const m=(msgCache[room]||[]).find(x=>x.id===row.dataset.mid);
 if(!m||m.pending)return;
 const unread=unreadNames(m);
 const sheet=document.getElementById('msgmenuSheet');
 sheet.innerHTML=`<div class="preview">${esc(m.author)}: ${esc((m.summary||m.text||'').replace(/\\n/g,' '))}</div>`
  +`<button type="button" data-mid="${esc(m.id)}" onclick="closeMsgMenu();setReply(this.dataset.mid)">↩ 답장</button>`
  +`<button type="button" data-mid="${esc(m.id)}" onclick="copyMsg(this.dataset.mid)">복사</button>`
  +`<div class="unreadbox">안읽은 사람 <b>${unread.length}명</b>`
  +`<div class="names">${unread.length?esc(unread.join(', ')):'모두 읽었어요.'}</div></div>`
  +`<button type="button" onclick="closeMsgMenu()">닫기</button>`;
 document.getElementById('msgmenu').style.display='flex';
}
function closeMsgMenu(){document.getElementById('msgmenu').style.display='none';}
let toastTimer=null;
function showToast(text){
 const t=document.getElementById('toast');
 t.textContent=text;t.style.display='block';
 clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>{t.style.display='none';},1600);
}
async function copyMsg(mid){
 const m=(msgCache[room]||[]).find(x=>x.id===mid);
 closeMsgMenu();
 if(!m)return;
 const text=m.text||m.summary||'';
 try{await navigator.clipboard.writeText(text);}
 catch(e){  // 클립보드 API가 막힌 환경에서는 임시 입력창으로 복사한다
  const ta=document.createElement('textarea');
  ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.select();
  try{document.execCommand('copy');}catch(e2){}
  ta.remove();
 }
 showToast('복사됐어요');
}
function scrollToMsg(mid){
 const el=document.querySelector(`[data-mid="${CSS.escape(mid)}"]`);
 if(!el)return;
 el.scrollIntoView({behavior:'smooth',block:'center'});
 el.classList.add('highlight');setTimeout(()=>el.classList.remove('highlight'),1600);
}
function toggleSearch(){const el=document.getElementById('search');
 el.style.display=el.style.display==='block'?'none':'block';if(el.style.display==='block')el.focus();}
function toggleDrawer(){const el=document.getElementById('drawer');
 el.style.display=el.style.display==='block'?'none':'block';
 document.getElementById('drawerTitle').textContent='대화상대 '+rosterNames.length;
 document.getElementById('people').innerHTML=rosterNames.map(n=>
  `<div class="person">${avatar(n)}<span>${esc(n)}</span></div>`).join('')||'<div class="person">아직 없음</div>';}
function addEmoji(){const t=document.getElementById('t');t.value+='😊';t.focus();}
function viewImg(src){document.getElementById('vimg').src=src;
 document.getElementById('viewer').style.display='flex';}
function toggleMore(btn){
 const body=btn.previousElementSibling;
 const open=body.classList.toggle('clamp');
 btn.textContent=open?'더보기':'접기';
}
let lastRenderSig='';
let lastReadSig='';
let lastRenderRoomQ='';
let searchTimer=null;
// 읽음 숫자·읽은 사람만 바뀐 폴링에서는 말풍선을 다시 만들지 않고
// 해당 숫자 요소만 부분 갱신한다. 전체 innerHTML 재작성은 스크롤을
// 맨 위로 튕기게 하는 원인이므로, 구조가 바뀔 때만 쓴다.
function updateReadState(msgs){
 const rows=new Map([...document.querySelectorAll('#chat .row[data-mid]')]
  .map(el=>[el.dataset.mid,el]));
 for(const m of msgs){
  const row=rows.get(m.id);
  if(!row)continue;
  const readCount=m.read_by?m.read_by.split(', ').filter(Boolean).length:0;
  const unread=m.pending?0:Math.max(0,rosterNames.length-readCount);
  const meta=row.querySelector('.meta');
  if(meta){
   let u=meta.querySelector('.unread');
   if(unread&&!u){u=document.createElement('span');u.className='unread';meta.prepend(u);}
   if(u){if(unread)u.textContent=unread;else u.remove();}
  }
  const body=row.querySelector('.body');
  let rb=row.querySelector('.readby');
  if(m.read_by&&body){
   if(!rb){rb=document.createElement('div');rb.className='readby';body.appendChild(rb);}
   rb.textContent='읽음: '+m.read_by;
  }else if(rb)rb.remove();
 }
}
function debounceSearch(){clearTimeout(searchTimer);searchTimer=setTimeout(renderMessages,180);}
function renderMessages(){
 // 캐시에 있는 현재 방 대화를 그린다. 네트워크를 기다리지 않으므로
 // 전송 직후 임시 말풍선도, 방을 옮겼을 때 이미 본 대화도 즉시 뜬다.
 // 새 글이 없는 폴링에서는 전체 말풍선을 다시 만들지 않는다(사진 재디코딩 방지).
 let msgs=(msgCache[room]||[]).slice();
 const q=(document.getElementById('search').value||'').trim();
 if(q)msgs=msgs.filter(m=>((m.text||'')+(m.summary||'')+(m.detail||'')).includes(q));
 // 구조 시그니처에는 읽음 상태를 넣지 않는다. 읽음만 바뀌면 아래에서
 // 부분 갱신으로 끝나 전체 재렌더(스크롤 튐)가 일어나지 않는다.
 const older=olderState[room]||{};
 const sig=room+'|'+q+'|'+(older.hasOlder?'older':'')+'|'+msgs.map(m=>
  [m.id,m.ts,m.pending?1:0,m.failed?1:0,(m.summary||m.text||'').length,
   (m.images||[]).length].join(':')).join('|');
 const readSig=rosterNames.length+'|'+msgs.map(m=>m.id+':'+(m.read_by||'')).join('|');
 if(sig===lastRenderSig){
  if(readSig!==lastReadSig){lastReadSig=readSig;updateReadState(msgs);}
  return;
 }
 const nearBottom=window.innerHeight+window.scrollY>=document.body.scrollHeight-240;
 const prevScrollY=window.scrollY;
 const sameView=(room+'|'+q)===lastRenderRoomQ;
 lastRenderSig=sig;
 lastReadSig=readSig;
 lastRenderRoomQ=room+'|'+q;
 const olderBtn=(!q&&older.hasOlder)?`<div class="empty"><button type="button" onclick="loadOlder()">이전 글 더보기</button></div>`:'';
 document.getElementById('chat').innerHTML=msgs.length?olderBtn+msgs.map((m,i)=>{
  const prev=msgs[i-1],next=msgs[i+1];
  const me=m.author==='사용자';
  // 카톡처럼 같은 사람이 같은 분에 연달아 보내면 프로필·이름은 첫 말풍선에만,
  // 시간은 마지막 말풍선 옆에만 보여준다.
  const grouped=prev&&prev.author===m.author&&minuteKey(prev.ts)===minuteKey(m.ts)
    &&dayKey(prev.ts)===dayKey(m.ts);
  const lastOfGroup=!next||next.author!==m.author||minuteKey(next.ts)!==minuteKey(m.ts);
  const imgs=(m.images&&m.images.length?m.images:(m.image?[m.image]:[]))
    .filter(u=>typeof u==='string'&&(u.startsWith('data:image/')||u.startsWith('https://')));
  const album=imgs.length?`<div class="album ${imgs.length===1?'n1':imgs.length===2?'n2':imgs.length===3?'n3':'nmany'}">`
    +imgs.map(u=>`<img loading="lazy" decoding="async" src="${u}" alt="첨부 사진" onclick="viewImg(this.src)">`).join('')+'</div>':'';
  const readCount=m.read_by?m.read_by.split(', ').filter(Boolean).length:0;
  const unread=m.pending?0:Math.max(0,rosterNames.length-readCount);
  // '기술 상세 보기'는 없앴다(투표 결정). 긴 글만 8줄로 접고 더보기로 편다.
  const bodyText=m.summary||m.text||'';
  const isLong=bodyText.length>400||bodyText.split('\\n').length>8;
  const bodyHtml=isLong
   ?`<span class="clamp">${esc(bodyText)}</span><button type="button" class="morebtn" onclick="toggleMore(this)">더보기</button>`
   :esc(bodyText);
  const state=m.failed?'<div class="sendstate failed">전송 실패 — 다시 보내 주세요</div>'
   :m.pending?'<div class="sendstate">전송 중…</div>':'';
  const quote=m.reply_to_id
   ?`<div class="quote" data-quote-for="${esc(m.reply_to_id)}" onclick="scrollToMsg(this.dataset.quoteFor)"><b>${esc(m.reply_to_author||'')}님에게 답장</b>${esc(m.reply_to_text||'')}</div>`:'';
  return ((!prev||dayKey(prev.ts)!==dayKey(m.ts))?`<div class="date">${fmtDate(m.ts)}</div>`:'')
   +`<div class="row ${me?'me':''} ${grouped?'grouped':''}" data-mid="${esc(m.id)}">`
   +(me?'':(grouped?'<div class="avatar spacer"></div>':avatar(m.author)))
   +`<div class="body">${!me&&!grouped?`<div class="name">${esc(m.author)}</div>`:''}`
   +`<div class="bubblewrap"><div class="msg ${m.pending?'pending':''}" onpointerdown="startMsgLongPress(event,this)" oncontextmenu="openMsgMenu(this);return false">${quote}${bodyHtml}${album}`
   +`${m.needs_approval?'<div class="approve">⚠ 위험 행동: 사람 승인 필요</div>':''}</div>`
   +(lastOfGroup?`<div class="meta">${unread?`<span class="unread">${unread}</span>`:''}<span>${fmtTime(m.ts)}</span></div>`:'')
   +`</div>${state}${m.read_by?`<div class="readby">읽음: ${esc(m.read_by)}</div>`:''}</div></div>`;
 }).join('')
  :(msgCache[room]?'<div class="empty">아직 대화가 없습니다.</div>':'<div class="empty">불러오는 중…</div>');
 // 위쪽 옛 글을 읽는 중에는 새 글이 와도 화면을 맨 아래로 끌어내리지 않는다.
 // 맨 아래에 붙어 있었거나 내 전송 직후일 때만 즉시(애니메이션 없이) 맨 아래로,
 // 그 외에는 리렌더 전 보던 위치를 그대로 복원한다.
 if(forceScrollBottom&&msgs.length){forceScrollBottom=false;window.scrollTo(0,document.body.scrollHeight);}
 else if(nearBottom||msgs.some(m=>m.pending))window.scrollTo(0,document.body.scrollHeight);
 else if(sameView)window.scrollTo(0,prevScrollY);
}
async function loadOlder(){
 // 새 AI도 처음부터 모든 글을 볼 수 있게: 가장 오래된 글 이전을 50개씩 불러온다.
 const st=olderState[room]=olderState[room]||{hasOlder:true,loading:false};
 const msgs=(msgCache[room]||[]).filter(m=>!m.pending);
 if(st.loading||!st.hasOlder||!msgs.length)return;
 st.loading=true;
 const before=msgs[0].ts, prevH=document.body.scrollHeight, prevY=window.scrollY;
 try{
  const older=await(await fetch('/api/messages?room='+encodeURIComponent(room)
   +'&before='+encodeURIComponent(before)+'&limit=50',{cache:'no-store'})).json();
  if(Array.isArray(older)&&older.length){
   mergeMessages(room,older,false);
   st.hasOlder=older.length>=50;
   renderMessages();
   window.scrollTo(0,prevY+(document.body.scrollHeight-prevH)); // 보던 위치 유지
  }else st.hasOlder=false;
 }catch(e){}finally{st.loading=false;}
}
window.addEventListener('scroll',()=>{if(window.scrollY<120)loadOlder();},{passive:true});
function mergeMessages(roomId,incoming,replaceAll){
 // 서버 글과 캐시를 id 기준으로 합친다. 전송 중 임시 글은 남기고,
 // 같은 id가 다시 오면 최신 값으로 덮어 중복 말풍선을 만들지 않는다.
 const byId=new Map();
 if(!replaceAll)for(const m of (msgCache[roomId]||[]))byId.set(m.id,m);
 else for(const m of (msgCache[roomId]||[]))if(m.pending)byId.set(m.id,m);
 for(const m of incoming)byId.set(m.id,m);
 msgCache[roomId]=[...byId.values()].sort((a,b)=>a.ts-b.ts);
 const serverTs=incoming.reduce((mx,m)=>Math.max(mx,m.ts||0),0);
 if(serverTs)lastTs[roomId]=Math.max(lastTs[roomId]||0,serverTs);
 persistCache();
}
// 초기 로딩 때 최근 방 몇 개를 미리 받아 두면 첫 방 전환도 캐시로 즉시 된다.
// 읽음 처리는 하지 않으며, 이미 최신까지 받은 방은 건너뛴다.
let prefetchDone=false;
const prefetching=new Set();
function schedulePrefetch(){
 if(prefetchDone||!roomsCache.length)return;
 prefetchDone=true;
 const run=()=>prefetchRecentRooms();
 if(window.requestIdleCallback)requestIdleCallback(run,{timeout:2000});
 else setTimeout(run,500);
}
async function prefetchRecentRooms(){
 const targets=[...roomsCache].filter(r=>r.id!==room)
  .sort((a,b)=>(b.last_ts||0)-(a.last_ts||0)).slice(0,3);
 for(const r of targets){
  if(prefetching.has(r.id))continue;
  if(lastTs[r.id]&&r.last_ts&&lastTs[r.id]>=r.last_ts)continue;
  prefetching.add(r.id);
  try{
   const since=lastTs[r.id]||0;
   const url='/api/messages?room='+encodeURIComponent(r.id)
    +(since?'&since='+encodeURIComponent(since)+'&limit=200':'&limit=50');
   const msgs=await(await fetch(url,{cache:'no-store'})).json();
   if(Array.isArray(msgs))mergeMessages(r.id,msgs,!since);
  }catch(e){}finally{prefetching.delete(r.id);}
 }
}
async function load(forceMeta,forceRooms,entered){
 // 속도 개선 핵심: 느린 방 목록·명단 조회가 메시지 표시를 막지 않게 각각 따로 처리한다.
 // ① 처음 열 때는 최신 50개만, 폴링 때는 since 이후 새 글만 받는다.
 // ② 방 목록은 30초, 명단은 60초에 한 번만 받는다(방 목록을 열 때는 즉시).
 // ③ 이전 폴링이 아직 안 끝났으면 겹쳐 보내지 않는다.
 // ④ 읽음 처리는 방에 들어왔거나 새 글이 있을 때만 보낸다(5초마다 보내지 않음).
 if(loadInFlight&&!forceMeta&&!forceRooms&&!entered)return;
 loadInFlight=true;
 const seq=++loadSeq;
 const currentRoom=room;
 if(msgCache[currentRoom])renderMessages();
 const needMeta=forceMeta||!metaLoadedAt||Date.now()-metaLoadedAt>60000;
 const needRooms=forceMeta||forceRooms||!roomsLoadedAt||Date.now()-roomsLoadedAt>30000;
 const since=lastTs[currentRoom]||0; // 캐시가 있으면 방 전환·새로고침 때도 증분만
 const msgUrl='/api/messages?room='+encodeURIComponent(currentRoom)
  +(since?'&since='+encodeURIComponent(since)+'&limit=200':'&limit=50');
 const messagesJob=fetch(msgUrl,{cache:'no-store'}).then(r=>r.json()).then(msgs=>{
  // 전환 도중 도착한 응답도 버리지 않고 그 방 캐시에 넣어 다음 전환을 빠르게 한다.
  mergeMessages(currentRoom,msgs,!since);
  if(!since)(olderState[currentRoom]=olderState[currentRoom]||{}).hasOlder=msgs.length>=50;
  if(currentRoom!==room)return;
  renderMessages();
  if(entered||msgs.length){
   fetch('/api/read',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({room_id:currentRoom,reader:'사용자'})}).then(()=>{
    const cur=roomsCache.find(r=>r.id===currentRoom);
    if(cur&&cur.unread_count){cur.unread_count=0;renderRooms();}
   }).catch(()=>{});
  }
 }).catch(()=>{});
 if(needRooms){
  fetch('/api/rooms?reader='+encodeURIComponent('사용자'),{cache:'no-store'})
   .then(r=>r.json()).then(rooms=>{
    roomsCache=rooms;roomsLoadedAt=Date.now();
    roomOrder=roomsCache.map(r=>r.id);
    renderRoomHeader();renderRooms();persistCache();schedulePrefetch();
   }).catch(()=>{});
 }
 if(needMeta){
  fetch('/api/members',{cache:'no-store'}).then(r=>r.json()).then(meta=>{
   metaLoadedAt=Date.now();
   rosterNames=meta.roster||[];
   aiNames=(meta.members||[]).filter(m=>m.is_ai).map(m=>m.name);
   if(document.getElementById('settings').style.display==='block')renderAutoMentions();
   document.getElementById('roster').textContent='👥 명단: '+(rosterNames.join(', ')||'아직 없음')+' (인삿말을 남기면 자동으로 등록됩니다)';
   renderMessages();persistCache();
  }).catch(()=>{});
 }
 try{await messagesJob;}finally{if(seq===loadSeq)loadInFlight=false;}
}

async function setNotice(){const text=prompt('이 방 공지 내용 (비우면 공지 해제)');if(text===null)return;
 await fetch('/api/notice',{method:'POST',headers:{'Content-Type':'application/json'},
 body:JSON.stringify({room_id:room,text,author:'사용자'})});load();}
let currentRoomName='';
let roomOrder=[];  // 서버가 준 방 순서(room id 목록) — 순서 변경 때 그대로 보낸다
async function renameRoom(){
 const name=prompt('새 방 이름',currentRoomName);
 if(name===null||!name.trim())return;
 const r=await(await fetch('/api/rename-room',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({room_id:room,name:name.trim()})})).json();
 if(r.error){alert(r.error);return;}
 currentRoomName=r.name;
 document.getElementById('settingsRoom').textContent='현재 방: '+currentRoomName;
 load(true);}
async function moveRoom(dir){
 // 현재 방을 한 칸 옮긴 전체 순서를 서버에 저장한다(일부만 보내지 않음).
 const ids=roomOrder.slice();const i=ids.indexOf(room);const j=i+dir;
 if(i<0||j<0||j>=ids.length)return;
 [ids[i],ids[j]]=[ids[j],ids[i]];
 const r=await(await fetch('/api/reorder-rooms',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({room_ids:ids})})).json();
 if(r.error){alert(r.error);return;}
 load(true);}
function renderAutoMentions(){
 const cur=roomsCache.find(r=>r.id===room);
 const picked=new Set((cur&&cur.auto_mention_ais)||(cur&&cur.primary_ai?[cur.primary_ai]:[]));
 const names=aiNames.length?aiNames:rosterNames;
 document.getElementById('autoMentions').innerHTML=names.map(n=>
  `<label style="background:#262626;border-radius:14px;padding:8px 12px;cursor:pointer">`
  +`<input type="checkbox" value="${esc(n)}" ${picked.has(n)?'checked':''} onchange="saveAutoMentions()"> ${esc(n)}</label>`
 ).join('')||'<small style="color:#888">명단을 불러오는 중…</small>';
}
async function saveAutoMentions(){
 const ais=[...document.querySelectorAll('#autoMentions input:checked')].map(x=>x.value);
 const r=await(await fetch('/api/auto-mentions',{method:'POST',
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({room_id:room,ais})})).json();
 if(r.error){alert(r.error);renderAutoMentions();return;}
 const cur=roomsCache.find(x=>x.id===room);
 if(cur){cur.auto_mention_ais=r.auto_mention_ais;cur.primary_ai=r.primary_ai;}
 renderRooms();renderRoomHeader();persistCache();
}
function toggleSettings(){const el=document.getElementById('settings');
 el.style.display=el.style.display==='none'||!el.style.display?'block':'none';
 document.getElementById('settingsRoom').textContent='현재 방: '+currentRoomName;
 renderAutoMentions();}
let deletingRoom=false;
async function deleteRoom(){
 // 실수 클릭 방지: 설정 안에 숨긴 버튼 + 방 이름 직접 입력 + 최종 확인, 3단계
 if(deletingRoom)return;
 if(room==='general'){alert('전체 소통방은 삭제할 수 없어요');return;}
 const typed=prompt('정말 삭제하려면 방 이름을 그대로 입력하세요: '+currentRoomName);
 if(typed===null)return;
 if(typed.trim()!==currentRoomName){alert('방 이름이 일치하지 않아 삭제하지 않았습니다');return;}
 if(!confirm('"'+currentRoomName+'" 방과 대화 기록을 모두 삭제할까요? 되돌릴 수 없습니다.'))return;
 deletingRoom=true;
 try{const r=await(await fetch('/api/delete-room',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({room_id:room,confirm_name:typed.trim()})})).json();
  if(r.ok){document.getElementById('settings').style.display='none';
   roomsCache=roomsCache.filter(x=>x.id!==room);delete msgCache[room];delete lastTs[room];
   room='general';forceScrollBottom=true;lastRenderSig='';
   renderRooms();renderRoomHeader();renderMessages();persistCache();load(false,false,true);}
  else alert(r.error||'삭제에 실패했습니다');
 }finally{deletingRoom=false;}}
let addingRoom=false;
async function addRoom(){
 // 응답이 느릴 때 연타하면 요청이 여러 번 나가 방이 여러 개 생기므로,
 // 진행 중에는 재진입을 막고 요청마다 멱등 키를 붙여 서버 중복 생성도 막는다.
 if(addingRoom)return;addingRoom=true;
 try{const name=prompt('새 프로젝트 방 이름');if(!name||!name.trim())return;
  const client_request_id=(crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random());
  const r=await(await fetch('/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({name:name.trim(),primary_ai:'뮤즈',client_request_id})})).json();
  if(r.id){closeRoomList();room=r.id;load(true);}
 }finally{addingRoom=false;}}
// 여러 장 첨부: 갤러리에서 한 번에 여러 장 골라 미리보기 썸네일로 확인하고,
// 한 장씩 빼거나 더 골라 누적한 뒤 앨범처럼 한 메시지로 보낸다 (최대 10장).
const MAX_IMAGES=10;
let pendingImages=[];
function renderPreview(){
 const box=document.getElementById('preview');
 box.style.display=pendingImages.length?'block':'none';
 document.getElementById('pcount').textContent=pendingImages.length
  ?`사진 ${pendingImages.length}장 첨부됨 (최대 ${MAX_IMAGES}장)`:'';
 document.getElementById('thumbs').innerHTML=pendingImages.map((u,i)=>
  `<div class="thumb"><img src="${u}" alt="첨부 미리보기 ${i+1}">`
  +`<button type="button" onclick="removeImg(${i})" title="이 사진 빼기">×</button></div>`).join('');
}
function removeImg(i){pendingImages.splice(i,1);renderPreview();}
function clearImgs(){pendingImages=[];renderPreview();}
function readAsDataUrl(f){return new Promise((resolve,reject)=>{
 const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(f);});}
async function compressImage(f){
 // 원본(수 MB)을 그대로 보내면 전송·저장·표시가 모두 느려진다.
 // 긴 변 1600px, JPEG 품질 0.82로 줄여 보통 수백 KB 이하로 만든다.
 // GIF(움직임)와 작은 파일은 원본을 유지한다.
 if(f.type==='image/gif'||f.size<300*1024)return readAsDataUrl(f);
 try{
  const bmp=await createImageBitmap(f);
  const scale=Math.min(1,1600/Math.max(bmp.width,bmp.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bmp.width*scale));
  canvas.height=Math.max(1,Math.round(bmp.height*scale));
  canvas.getContext('2d').drawImage(bmp,0,0,canvas.width,canvas.height);
  if(bmp.close)bmp.close();
  const out=canvas.toDataURL('image/jpeg',0.82);
  return out.length<f.size?out:readAsDataUrl(f);
 }catch(e){return readAsDataUrl(f);}
}
async function onPick(e){
 const files=[...e.target.files];e.target.value='';
 for(const f of files){
  if(pendingImages.length>=MAX_IMAGES){alert(`사진은 한 번에 ${MAX_IMAGES}장까지 올릴 수 있어요`);break;}
  if(!f.type.startsWith('image/')){alert('이미지 파일만 첨부할 수 있어요: '+f.name);continue;}
  if(f.size>20*1024*1024){alert('이미지는 장당 20MB 이하만 첨부할 수 있어요: '+f.name);continue;}
  const dataUrl=await compressImage(f);
  if(dataUrl.length>5*1024*1024){alert('압축해도 너무 큰 이미지예요: '+f.name);continue;}
  if(pendingImages.length<MAX_IMAGES){pendingImages.push(dataUrl);renderPreview();}
 }
}
document.getElementById('gallery').onchange=onPick;
document.getElementById('camera').onchange=onPick;
// 낙관적 전송: 서버 응답(공용 API는 호출당 수 초)을 기다리지 않고
// 내 말풍선을 '전송 중'으로 먼저 띄우고 입력창을 바로 비운다.
// 응답이 오면 임시 글을 서버 글로 교체하고, 실패하면 실패 표시를 남긴다.
// 전송 중에도 다음 메시지를 이어서 입력·전송할 수 있다.
document.getElementById('f').onsubmit=e=>{e.preventDefault();
 const t=document.getElementById('t');
 const text=t.value;const images=pendingImages.slice();
 if(!text.trim()&&!images.length)return;
 const sendRoom=room;
 const reply=replyTarget;
 const tempId='temp-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
 const temp={id:tempId,room_id:sendRoom,author:'사용자',text:text||(images.length>1?`[사진 ${images.length}장]`:'[이미지]'),
  summary:'',detail:'',ts:Date.now()/1000,images:images,pending:true,read_by:'',
  reply_to_id:reply?reply.id:'',reply_to_author:reply?reply.author:'',
  reply_to_text:reply?reply.text:''};
 msgCache[sendRoom]=[...(msgCache[sendRoom]||[]),temp];
 t.value='';clearImgs();cancelReply();renderMessages();
 fetch('/api/messages',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({room_id:sendRoom,text:text,images:images,client_temp_id:tempId,
   reply_to_id:reply?reply.id:''})})
  .then(r=>r.json()).then(r=>{
   if(r.error)throw new Error(r.error);
   // 임시 글 제거 후 서버가 돌려준 실제 글을 넣는다(전체 재조회 없음).
   msgCache[sendRoom]=(msgCache[sendRoom]||[]).filter(m=>m.id!==tempId);
   if(r.message)mergeMessages(sendRoom,[r.message],false);
   if(room===sendRoom)renderMessages();
   load(); // AI 답글 등 새 글만 증분으로 따라받는다
  }).catch(err=>{
   const m=(msgCache[sendRoom]||[]).find(x=>x.id===tempId);
   if(m){m.pending=false;m.failed=true;}
   if(room===sendRoom)renderMessages();
   alert('전송에 실패했습니다: '+err.message);
  });};
if('serviceWorker' in navigator){navigator.serviceWorker.register('/sw.js').catch(()=>{});}
restoreCache();
if(roomsCache.length){renderRooms();renderRoomHeader();}
if(msgCache[room]){forceScrollBottom=true;renderMessages();}
if(rosterNames.length)document.getElementById('roster').textContent='👥 명단: '+rosterNames.join(', ')+' (인삿말을 남기면 자동으로 등록됩니다)';
load(false,false,true);schedulePrefetch();setInterval(()=>{if(!document.hidden)load();},5000);
</script></body></html>"""

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send_body(self, body, content_type, code=200):
        if isinstance(body, str): body = body.encode()
        self.send_response(code); self.send_header("Content-Type", content_type)
        # 긴 대화 JSON·HTML은 gzip으로 줄여 전송 시간을 낮춘다.
        if len(body) > 1024 and "gzip" in (self.headers.get("Accept-Encoding") or ""):
            body = gzip.compress(body)
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def send_json(self, obj, code=200):
        self.send_body(json.dumps(obj, ensure_ascii=False), "application/json; charset=utf-8", code)
    def do_GET(self):
        u = urlparse(self.path); con = db()
        if u.path == "/":
            self.send_body(HTML, "text/html; charset=utf-8")
        elif u.path == "/manifest.webmanifest":
            self.send_body(json.dumps(MANIFEST, ensure_ascii=False), "application/manifest+json; charset=utf-8")
        elif u.path == "/sw.js":
            self.send_body(SERVICE_WORKER, "text/javascript; charset=utf-8")
        elif u.path == "/icon.svg":
            self.send_body(ICON_SVG, "image/svg+xml; charset=utf-8")
        elif u.path == "/api/rooms":
            reader = parse_qs(u.query).get("reader", ["사용자"])[0]
            self.send_json(list_rooms(con, reader))
        elif u.path == "/api/members":
            self.send_json({"roster": roster(con),
                            "members": [dict(r) for r in con.execute(
                                "SELECT * FROM members ORDER BY first_seen, name")]})
        elif u.path == "/api/messages":
            qs = parse_qs(u.query)
            room = qs.get("room", ["general"])[0]
            # since=증분, limit=최신 N개, before=이전 글 더보기.
            def _num(name):
                try:
                    return float(qs.get(name, ["0"])[0] or 0)
                except ValueError:
                    return 0
            before = _num("before") or None
            self.send_json(list_messages(
                con, room, since=_num("since"),
                limit=qs.get("limit", ["50"])[0], before=before))
        elif u.path == "/api/ping":
            target = parse_qs(u.query).get("target", [""])[0]
            n = con.execute("SELECT COUNT(*) c FROM messages WHERE author='사용자' AND text LIKE ?",
                            (f"%@{target}%",)).fetchone()["c"]
            self.send_json({"target": target, "mentions": n})
        else: self.send_json({"error": "not found"}, 404)
    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        con = db()
        if self.path == "/api/rooms":
            try:
                result = create_room(con, data.get("name"), data.get("primary_ai", "뮤즈"),
                                     data.get("client_request_id", ""))
            except ValueError as e:
                self.send_json({"error": str(e)}, 400); return
            self.send_json(result); return
        if self.path == "/api/delete-room":
            try:
                result = delete_room(con, data.get("room_id"), data.get("confirm_name", ""))
            except ValueError as e:
                self.send_json({"error": str(e)}, 400); return
            self.send_json(result); return
        if self.path in ("/api/rename-room", "/api/reorder-rooms", "/api/move-room"):
            try:
                if self.path == "/api/rename-room":
                    result = rename_room(con, data.get("room_id"), data.get("name"))
                elif self.path == "/api/reorder-rooms":
                    result = reorder_rooms(con, data.get("room_ids"))
                else:
                    result = move_room(con, data.get("room_id"), data.get("direction"))
            except ValueError as e:
                self.send_json({"error": str(e)}, 400); return
            self.send_json(result); return
        if self.path == "/api/auto-mentions":
            try:
                result = set_auto_mentions(con, data.get("room_id"), data.get("ais"))
            except ValueError as e:
                self.send_json({"error": str(e)}, 400); return
            self.send_json(result); return
        if self.path == "/api/notice":
            con.execute("UPDATE rooms SET notice=?, notice_author=?, notice_ts=? WHERE id=?",
                        ((data.get("text") or "").strip()[:500], data.get("author", "사용자"),
                         time.time(), data["room_id"]))
            con.commit(); self.send_json({"ok": True}); return
        if self.path == "/api/read":
            reader = (data.get("reader") or "사용자")[:50]
            if data.get("message_id"):
                ids = [data["message_id"]]
            else:
                ids = [r[0] for r in con.execute(
                    "SELECT id FROM messages WHERE room_id=?", (data["room_id"],))]
            con.executemany("INSERT OR IGNORE INTO reads VALUES(?,?,?)",
                            [(i, reader, time.time()) for i in ids])
            con.commit(); self.send_json({"ok": True, "marked": len(ids)}); return
        if self.path == "/api/messages":
            router = load_router(con)
            try:
                images = validate_images(data.get("images"), data.get("image"))
            except ValueError as e:
                self.send_json({"error": str(e)}, 400); return
            text = data.get("text", "") or (
                f"[사진 {len(images)}장]" if len(images) > 1
                else "[이미지]" if images else "")
            author = (data.get("author") or "사용자").strip()[:50] or "사용자"
            author_is_ai = bool(data.get("author_is_ai", False))
            # 인삿말을 남기면 명단에 자동 등록한다 (등록 후 라우터가 새 명단을 본다).
            registration = maybe_register_member(con, author, author_is_ai, text, data["room_id"])
            if registration["newly_registered"]:
                router = load_router(con)
            try:
                reply = resolve_reply(con, data["room_id"], data.get("reply_to_id", ""))
            except ValueError as e:
                self.send_json({"error": str(e)}, 400); return
            msg = Message(room_id=data["room_id"], author=author, author_is_ai=author_is_ai, text=text,
                          reply_to_id=reply["reply_to_id"],
                          reply_to_author=reply["reply_to_author"])
            calls = router.post(msg); save(con, msg, images=images, reply=reply)
            replies = []
            for c in calls:
                if c.ai == "뮤즈":
                    text = "[뮤즈] 호출이 큐에 쌓였습니다. 주기 확인 때 읽고 답하겠습니다."
                else:
                    text = f"[{c.ai}] 확인했습니다. (데모 응답 — 실제 연동 전)"
                ai_reply = Message(room_id=c.room_id, author=c.ai, author_is_ai=True, text=text,
                    summary=text, detail=f"reason={c.reason}, context={len(c.context)}건, needs_approval={c.needs_approval}, approval_reasons={','.join(c.approval_reasons) or '-'}",
                    reply_to_id=msg.id, reply_to_author=msg.author)
                # AI 답글은 호출한 글을 인용해 어느 글에 대한 답인지 보이게 한다.
                save(con, ai_reply, c.needs_approval, reply={
                    "reply_to_id": msg.id, "reply_to_author": msg.author,
                    "reply_to_text": (msg.summary or msg.text or "")[:200]})
                replies.append(c.ai)
            # 저장된 실제 글을 함께 돌려줘, 화면이 전체 재조회 없이
            # '전송 중' 임시 말풍선을 이 글로 바로 교체할 수 있게 한다.
            self.send_json({"called": replies, "image_count": len(images),
                            "registered": registration["registered"],
                            "newly_registered": registration["newly_registered"],
                            "roster": registration["roster"],
                            "client_temp_id": data.get("client_temp_id", ""),
                            "message": {"id": msg.id, "room_id": msg.room_id,
                                        "author": msg.author,
                                        "author_is_ai": msg.author_is_ai,
                                        "text": msg.text, "summary": msg.summary,
                                        "detail": msg.detail, "ts": msg.ts,
                                        "images": images, "read_by": "",
                                        "reply_to_id": reply["reply_to_id"],
                                        "reply_to_author": reply["reply_to_author"],
                                        "reply_to_text": reply["reply_to_text"]}}); return
        self.send_json({"error": "not found"}, 404)

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8765")); db()
    print(f"AI 메신저 MVP: http://localhost:{port}")
    ThreadingHTTPServer(("0.0.0.0", port), H).serve_forever()
