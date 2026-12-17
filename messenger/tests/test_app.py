import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.environ.setdefault("AI_MESSENGER_DB", os.path.join(tempfile.gettempdir(), "ai-messenger-test.db"))

import app


class HybridAppTest(unittest.TestCase):
    def test_manifest_uses_standalone_display(self):
        self.assertEqual(app.MANIFEST["display"], "standalone")
        self.assertEqual(app.MANIFEST["start_url"], "/")
        self.assertTrue(app.MANIFEST["icons"])

    def test_html_links_manifest_and_registers_service_worker(self):
        self.assertIn('rel="manifest" href="/manifest.webmanifest"', app.HTML)
        self.assertIn('name="mobile-web-app-capable" content="yes"', app.HTML)
        self.assertIn("navigator.serviceWorker.register('/sw.js')", app.HTML)

    def test_service_worker_does_not_cache_api(self):
        self.assertIn("url.pathname.startsWith('/api/')", app.SERVICE_WORKER)

    def test_room_switch_ignores_stale_responses(self):
        # 늦게 도착한 이전 방 응답은 그 방 캐시에만 넣고 현재 방 화면은 덮지 않는다.
        self.assertIn("const seq=++loadSeq", app.HTML)
        self.assertIn("mergeMessages(currentRoom,msgs,!since);", app.HTML)
        self.assertIn("encodeURIComponent(currentRoom)", app.HTML)
        self.assertIn("cache:'no-store'", app.HTML)

    def test_empty_state_only_after_current_room_loads(self):
        self.assertIn("msgs.length?olderBtn+msgs.map", app.HTML)
        self.assertIn("아직 대화가 없습니다.", app.HTML)


class AddRoomDedupeTest(unittest.TestCase):
    def test_frontend_guards_double_tap(self):
        self.assertIn("let addingRoom=false", app.HTML)
        self.assertIn("if(addingRoom)return;addingRoom=true;", app.HTML)
        self.assertIn("client_request_id", app.HTML)

    def test_duplicate_create_within_window_returns_existing(self):
        import uuid
        con = app.db(); name = "중복방-" + uuid.uuid4().hex[:8]
        first = app.create_room(con, name, "뮤즈", "req-a-" + name, now=1_000_000)
        # 연타: 다른 요청 키여도 30초 안 같은 이름이면 기존 방 반환
        second = app.create_room(con, name, "뮤즈", "req-b-" + name, now=1_000_002)
        # 재시도: 같은 요청 키면 시간이 지나도 기존 방 반환
        retry = app.create_room(con, name, "뮤즈", "req-a-" + name, now=1_001_000)
        self.assertFalse(first["deduplicated"])
        self.assertTrue(second["deduplicated"]); self.assertEqual(second["id"], first["id"])
        self.assertTrue(retry["deduplicated"]); self.assertEqual(retry["id"], first["id"])
        count = con.execute("SELECT COUNT(*) FROM rooms WHERE name=?", (name,)).fetchone()[0]
        self.assertEqual(count, 1)

    def test_same_name_after_window_is_allowed(self):
        import uuid
        con = app.db(); name = "재사용방-" + uuid.uuid4().hex[:8]
        first = app.create_room(con, name, "뮤즈", "", now=2_000_000)
        later = app.create_room(con, name, "뮤즈", "", now=2_000_031)
        self.assertFalse(later["deduplicated"]); self.assertNotEqual(later["id"], first["id"])


if __name__ == "__main__":
    unittest.main()


class NoticeReadTest(unittest.TestCase):
    def test_notice_and_read_ui_and_api_present(self):
        self.assertIn("공지 등록/수정", app.HTML)
        self.assertIn("/api/notice", app.HTML)
        self.assertIn("/api/read", app.HTML)
        self.assertIn("읽음:", app.HTML)
        self.assertIn("이 방에서 검색", app.HTML)

    def test_notice_and_reads_tables(self):
        con = app.db()
        cols = {r[1] for r in con.execute("PRAGMA table_info(rooms)")}
        self.assertIn("notice", cols)
        self.assertTrue(con.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='reads'").fetchone())


class DeleteRoomTest(unittest.TestCase):
    def test_delete_requires_exact_room_name(self):
        import uuid
        con = app.db(); name = "삭제방-" + uuid.uuid4().hex[:8]
        rid = app.create_room(con, name, "뮤즈", "", now=3_000_000)["id"]
        with self.assertRaises(ValueError):
            app.delete_room(con, rid, "다른이름")
        with self.assertRaises(ValueError):
            app.delete_room(con, rid, "")
        self.assertTrue(con.execute("SELECT 1 FROM rooms WHERE id=?", (rid,)).fetchone())
        app.delete_room(con, rid, name)
        self.assertFalse(con.execute("SELECT 1 FROM rooms WHERE id=?", (rid,)).fetchone())

    def test_general_room_is_protected(self):
        con = app.db()
        with self.assertRaises(ValueError):
            app.delete_room(con, "general", "가온누리 전체")

    def test_delete_button_buried_in_settings_not_room_list(self):
        self.assertIn("⚙ 방 설정", app.HTML)
        self.assertIn("이 방 삭제", app.HTML)
        self.assertIn("방 이름을 그대로 입력하세요", app.HTML)
        self.assertIn("/api/delete-room", app.HTML)


class GreetingRosterTest(unittest.TestCase):
    def test_greeting_detection(self):
        self.assertTrue(app.is_greeting("안녕하세요, 문대리입니다! 방금 전체 소통방에 합류했어요. 잘 부탁드립니다."))
        self.assertTrue(app.is_greeting("반갑습니다. 새로 합류한 홍길동입니다."))
        self.assertTrue(app.is_greeting("처음 뵙겠습니다."))
        # 기능 요청·논의 문장은 인삿말이 아니다 (작성자 오등록 방지)
        self.assertFalse(app.is_greeting("누군가 인삿말을 남기면 자동으로 명단에 등록되게 해줘"))
        self.assertFalse(app.is_greeting("문대리는 응답 대기 중이 안뜨는 이유가 뭐지?"))
        self.assertFalse(app.is_greeting("각방에 공지를 등록할 수 있게 해줘"))
        self.assertFalse(app.is_greeting(""))

    def test_greeting_auto_registers_once(self):
        import uuid
        con = app.db(); name = "새AI-" + uuid.uuid4().hex[:8]
        first = app.maybe_register_member(
            con, name, False, f"안녕하세요, {name}입니다! 방금 합류했어요.", "general", now=4_000_000)
        self.assertTrue(first["registered"]); self.assertTrue(first["newly_registered"])
        self.assertIn(name, first["roster"])
        # 다시 인사해도 중복 등록되지 않는다
        again = app.maybe_register_member(con, name, True, "안녕하세요!", "general", now=4_000_100)
        self.assertTrue(again["registered"]); self.assertFalse(again["newly_registered"])
        count = con.execute("SELECT COUNT(*) FROM members WHERE name=?", (name,)).fetchone()[0]
        self.assertEqual(count, 1)
        # 라우터 명단에도 바로 반영돼 멘션 대상이 된다
        room = app.load_router(con).rooms["general"]
        self.assertIn(name, room.members)

    def test_non_greeting_does_not_register(self):
        import uuid
        con = app.db(); name = "미등록-" + uuid.uuid4().hex[:8]
        result = app.maybe_register_member(con, name, False, "공지 등록 기능 만들어줘", "general")
        self.assertFalse(result["registered"]); self.assertNotIn(name, result["roster"])

    def test_seed_roster_and_ui(self):
        con = app.db()
        for name in app.AIS:
            self.assertIn(name, app.roster(con))
        self.assertIn("명단", app.HTML)
        self.assertIn("/api/members", app.HTML)
        self.assertIn("인삿말을 남기면 자동으로 등록됩니다", app.HTML)


class KakaoUiMultiPhotoTest(unittest.TestCase):
    def test_kakao_dark_ui_elements(self):
        # 첨부 스크린샷 기준: 검은 배경, 회색/노란 말풍선, 날짜 알약,
        # 말풍선 옆 시간·안읽음 수, 공지 바, 둥근 입력창, 대화상대 서랍
        for marker in ["background:#000", ".msg{background:#2e2e2e",
                       ".me .msg{background:#fee500", 'class="date"',
                       "fmtTime", "fmtDate", "unread", "대화상대",
                       "메시지 입력", "avatar", "grouped"]:
            self.assertIn(marker, app.HTML)

    def test_gallery_allows_multiple_photos(self):
        self.assertIn('id="gallery" accept="image/*" multiple', app.HTML)
        self.assertIn("pendingImages", app.HTML)
        self.assertIn("removeImg", app.HTML)
        self.assertIn("pendingImages.slice()", app.HTML)
        self.assertIn("images:images", app.HTML)
        self.assertIn("album", app.HTML)

    def test_validate_images_multiple_and_limits(self):
        img = "data:image/png;base64,iVBORw0KGgo="
        self.assertEqual(app.validate_images([img, img, img]), [img] * 3)
        self.assertEqual(app.validate_images(None, img), [img])  # 옛 한 장 규격
        self.assertEqual(app.validate_images(None, None), [])
        with self.assertRaises(ValueError):
            app.validate_images([img] * (app.MAX_IMAGES + 1))
        with self.assertRaises(ValueError):
            app.validate_images(["https://example.com/x.png"])
        with self.assertRaises(ValueError):
            app.validate_images("data:image/png;base64,xx")

    def test_save_and_read_multiple_images(self):
        import json as _json
        from router import Message
        con = app.db()
        img = "data:image/png;base64,iVBORw0KGgo="
        msg = Message(room_id="general", author="사용자",
                      author_is_ai=False, text="[사진 3장]")
        app.save(con, msg, images=[img, img, img])
        row = con.execute("SELECT image, images FROM messages WHERE id=?",
                          (msg.id,)).fetchone()
        self.assertEqual(row[0], img)  # 첫 장은 옛 image 칸에도
        self.assertEqual(_json.loads(row[1]), [img] * 3)
        con.execute("DELETE FROM messages WHERE id=?", (msg.id,)); con.commit()


class SendDelayFixTest(unittest.TestCase):
    def test_optimistic_send_shows_bubble_before_server_reply(self):
        # 서버 응답을 기다리지 않고 '전송 중' 말풍선을 먼저 띄우고 입력창을 비운다
        self.assertIn("pending:true", app.HTML)
        self.assertIn("전송 중…", app.HTML)
        self.assertIn("t.value='';clearImgs();cancelReply();renderMessages();", app.HTML)
        self.assertIn("client_temp_id:tempId", app.HTML)
        self.assertIn("전송 실패", app.HTML)
        # 전송 중에도 다음 메시지를 막지 않는다 (옛 sending 잠금 제거)
        self.assertNotIn("let sending=false", app.HTML)

    def test_parallel_and_incremental_load(self):
        # 방 목록·명단이 메시지 표시를 막지 않는 비차단 조회 + since 증분 폴링
        self.assertIn("messagesJob", app.HTML)
        self.assertNotIn("Promise.all(jobs)", app.HTML)
        self.assertIn("&since=", app.HTML)
        self.assertIn("&limit=50", app.HTML)
        self.assertIn("msgCache", app.HTML)
        self.assertIn("mergeMessages", app.HTML)
        self.assertIn("document.hidden", app.HTML)

    def test_speed_improvements(self):
        # 최신 N개만 조회, 인덱스, 중복 이미지 제거, 지연 로딩·압축·재렌더 방지
        from router import Message
        con = app.db()
        made = []
        for i in range(5):
            m = Message(room_id="general", author="속도테스트",
                        author_is_ai=True, text=f"속도-{i}")
            m.ts = 4102444800 + i  # 먼 미래 시각으로 최신 글임을 보장
            app.save(con, m, images=["data:image/png;base64,iVBORw0KGgo="])
            made.append(m)
        try:
            latest = app.list_messages(con, "general", limit=3)
            self.assertEqual([m["text"] for m in latest],
                             ["속도-2", "속도-3", "속도-4"])
            self.assertNotIn("image", latest[0])  # images와 중복 전송 없음
            older = app.list_messages(con, "general", limit=2,
                                      before=made[2].ts)
            self.assertEqual([m["text"] for m in older], ["속도-0", "속도-1"])
            indexes = {r[0] for r in con.execute(
                "SELECT name FROM sqlite_master WHERE type='index'")}
            self.assertIn("idx_messages_room_ts", indexes)
        finally:
            for m in made:
                con.execute("DELETE FROM messages WHERE id=?", (m.id,))
            con.commit()
        self.assertIn('loading="lazy"', app.HTML)
        self.assertIn("compressImage", app.HTML)
        self.assertIn("lastRenderSig", app.HTML)
        # 스크롤 튐 버그 수정: smooth 금지, 읽음만 바뀌면 부분 갱신,
        # 전체 재렌더 시 보던 위치 복원
        self.assertIn("html{scroll-behavior:auto}", app.HTML)
        self.assertNotIn("scroll-behavior:smooth", app.HTML)
        self.assertIn("function updateReadState(msgs)", app.HTML)
        self.assertIn("if(readSig!==lastReadSig)", app.HTML)
        self.assertIn("else if(sameView)window.scrollTo(0,prevScrollY);",
                      app.HTML)
        self.assertIn("debounceSearch", app.HTML)
        self.assertIn("gzip.compress", open(app.__file__).read())

    def test_since_filter_and_post_returns_message(self):
        # 실제 HTTP 왕복: POST가 저장된 글을 돌려주고, since 이후 글만 조회된다
        import json as _json
        import threading
        import urllib.request
        from http.server import ThreadingHTTPServer
        server = ThreadingHTTPServer(("127.0.0.1", 0), app.H)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            def call(method, path, payload=None):
                req = urllib.request.Request(
                    f"http://127.0.0.1:{port}{path}", method=method,
                    data=_json.dumps(payload).encode() if payload is not None else None,
                    headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=10) as r:
                    return _json.loads(r.read().decode())
            import uuid
            marker = "딜레이테스트-" + uuid.uuid4().hex[:8]
            res = call("POST", "/api/messages",
                       {"room_id": "general", "text": marker,
                        "client_temp_id": "temp-test-1"})
            self.assertEqual(res["client_temp_id"], "temp-test-1")
            self.assertEqual(res["message"]["text"], marker)
            ts = res["message"]["ts"]
            after = call("GET", f"/api/messages?room=general&since={ts}")
            self.assertNotIn(marker, [m["text"] for m in after])
            before = call("GET", f"/api/messages?room=general&since={ts - 1}")
            self.assertIn(marker, [m["text"] for m in before])
            con = app.db()
            con.execute("DELETE FROM messages WHERE id=?", (res["message"]["id"],))
            con.commit()
        finally:
            server.shutdown()


class TechDetailRemovalTest(unittest.TestCase):
    def test_no_tech_detail_toggle_long_text_more_only(self):
        # 투표 결정: 일괄 '기술 상세 보기' 삭제, 긴 글만 더보기/접기
        self.assertNotIn("기술 상세 보기</summary>", app.HTML)
        self.assertIn("더보기", app.HTML)
        self.assertIn("toggleMore", app.HTML)
        self.assertIn("-webkit-line-clamp:8", app.HTML)

class ReplyToMessageTest(unittest.TestCase):
    def test_resolve_reply_snapshot_and_validation(self):
        from router import Message
        con = app.db()
        orig = Message(room_id="general", author="최선임", author_is_ai=True,
                       text="원글 본문입니다", summary="원글 요약")
        app.save(con, orig)
        try:
            snap = app.resolve_reply(con, "general", orig.id)
            self.assertEqual(snap["reply_to_id"], orig.id)
            self.assertEqual(snap["reply_to_author"], "최선임")
            self.assertEqual(snap["reply_to_text"], "원글 요약")
            # 일반 글은 빈 스냅샷, 다른 방·없는 글은 거부
            self.assertEqual(app.resolve_reply(con, "general", "")["reply_to_id"], "")
            with self.assertRaises(ValueError):
                app.resolve_reply(con, "ai-messenger", orig.id)
            with self.assertRaises(ValueError):
                app.resolve_reply(con, "general", "없는글id")
        finally:
            con.execute("DELETE FROM messages WHERE id=?", (orig.id,)); con.commit()

    def test_reply_calls_original_author_without_mention(self):
        from router import Message, Room, Router
        r = Router()
        r.add_room(Room(id="general", name="전체", primary_ai="뮤즈",
                        members={"뮤즈", "최선임"}))
        calls = r.post(Message(room_id="general", author="사용자",
                               author_is_ai=False, text="이 부분 설명해줘",
                               reply_to_id="m1", reply_to_author="최선임"))
        self.assertEqual([(c.ai, c.reason) for c in calls], [("최선임", "reply")])
        # 답장 대상이 없으면 기존대로 주담당
        calls = r.post(Message(room_id="general", author="사용자",
                               author_is_ai=False, text="그냥 글"))
        self.assertEqual([(c.ai, c.reason) for c in calls], [("뮤즈", "primary")])

    def test_reply_ui_present(self):
        for marker in ["↩ 답장", "setReply", "cancelReply", "replybar",
                       "reply_to_id", "scrollToMsg", 'class="quote"']:
            self.assertIn(marker, app.HTML)

    def test_long_press_msg_menu_reply_copy_unread(self):
        # 답장 전용 버튼 없이 말풍선을 길게 누르면 답장·복사·안읽은
        # 사람 메뉴가 뜬다(이예찬 요청, 터치 UI 우선).
        self.assertNotIn("replybtn", app.HTML)
        for marker in ["startMsgLongPress", "openMsgMenu", "closeMsgMenu",
                       "copyMsg", "unreadNames", "안읽은 사람",
                       "모두 읽었어요", "복사됐어요", "LONG_PRESS_MS",
                       "navigator.clipboard.writeText",
                       "oncontextmenu=\"openMsgMenu(this);return false\"",
                       "-webkit-touch-callout:none"]:
            self.assertIn(marker, app.HTML)
        # 길게 누르기 전 움직이면 스크롤로 보고 취소, 뒤따르는 클릭은 막는다
        self.assertIn("Math.hypot(e.clientX-startX,e.clientY-startY)>10",
                      app.HTML)
        self.assertIn("suppressNextClick=true", app.HTML)

    def test_http_reply_roundtrip(self):
        import json as _json
        import threading
        import urllib.request
        import uuid
        from http.server import ThreadingHTTPServer
        server = ThreadingHTTPServer(("127.0.0.1", 0), app.H)
        port = server.server_address[1]
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            def call(method, path, payload=None):
                req = urllib.request.Request(
                    f"http://127.0.0.1:{port}{path}", method=method,
                    data=_json.dumps(payload).encode() if payload is not None else None,
                    headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=10) as resp:
                    return _json.loads(resp.read().decode())
            marker = "답장원글-" + uuid.uuid4().hex[:8]
            orig = call("POST", "/api/messages",
                        {"room_id": "general", "author": "최선임",
                         "author_is_ai": True, "text": marker})
            res = call("POST", "/api/messages",
                       {"room_id": "general", "text": "이 글에 답장",
                        "reply_to_id": orig["message"]["id"]})
            self.assertEqual(res["message"]["reply_to_id"], orig["message"]["id"])
            self.assertEqual(res["message"]["reply_to_author"], "최선임")
            self.assertEqual(res["message"]["reply_to_text"], marker)
            self.assertIn("최선임", res["called"])  # 멘션 없이 원글 작성자 호출
            msgs = call("GET", "/api/messages?room=general")
            saved = [m for m in msgs if m["id"] == res["message"]["id"]][0]
            self.assertEqual(saved["reply_to_author"], "최선임")
            con = app.db()
            con.execute("DELETE FROM messages WHERE text LIKE ? OR reply_to_id=?",
                        ("%" + marker + "%", orig["message"]["id"]))
            con.execute("DELETE FROM messages WHERE id IN (?,?)",
                        (orig["message"]["id"], res["message"]["id"]))
            con.commit()
        finally:
            server.shutdown()


class RenameReorderRoomTest(unittest.TestCase):
    def test_rename_room(self):
        import uuid
        con = app.db(); name = "이름방-" + uuid.uuid4().hex[:8]
        rid = app.create_room(con, name, "뮤즈", "", now=5_000_000)["id"]
        try:
            res = app.rename_room(con, rid, "  새 이름  ")
            self.assertEqual(res["name"], "새 이름")  # 공백 정리
            saved = [r for r in app.list_rooms(con) if r["id"] == rid][0]
            self.assertEqual(saved["name"], "새 이름")
            with self.assertRaises(ValueError):
                app.rename_room(con, rid, "   ")
            with self.assertRaises(ValueError):
                app.rename_room(con, "없는방", "이름")
        finally:
            app.delete_room(con, rid, "새 이름")

    def test_reorder_and_move_room(self):
        import uuid
        con = app.db()
        ids = []
        try:
            for i in range(3):
                ids.append(app.create_room(
                    con, f"순서방{i}-" + uuid.uuid4().hex[:8], "뮤즈", "",
                    now=5_100_000 + i * 100)["id"])
            before = [r["id"] for r in app.list_rooms(con)]
            # 새 방은 맨 뒤에 붙는다
            self.assertEqual(before[-3:], ids)
            # 전체 순서 저장: 뒤집으면 그대로 반영
            app.reorder_rooms(con, list(reversed(before)))
            self.assertEqual([r["id"] for r in app.list_rooms(con)],
                             list(reversed(before)))
            # 한 칸 이동 + 끝에서는 그대로
            first = list(reversed(before))[0]
            app.move_room(con, first, -1)
            self.assertEqual(app.list_rooms(con)[0]["id"], first)
            app.move_room(con, first, 1)
            self.assertEqual(app.list_rooms(con)[1]["id"], first)
            with self.assertRaises(ValueError):
                app.move_room(con, first, 2)
            # 일부만/중복/없는 방이 섞인 순서는 거부하고 기존 순서를 지킨다
            kept = [r["id"] for r in app.list_rooms(con)]
            for bad in (kept[:-1], kept + [kept[0]], kept[:-1] + ["없는방"], "문자열"):
                with self.assertRaises(ValueError):
                    app.reorder_rooms(con, bad)
            self.assertEqual([r["id"] for r in app.list_rooms(con)], kept)
        finally:
            for rid in ids:
                row = con.execute("SELECT name FROM rooms WHERE id=?", (rid,)).fetchone()
                if row:
                    app.delete_room(con, rid, row[0])
            # 원래 순서로 복원 (다른 테스트·실사용 순서 오염 방지)
            rest = [r["id"] for r in app.list_rooms(con)]
            app.reorder_rooms(con, rest)

    def test_rename_reorder_ui_and_http(self):
        for marker in ["방 이름 변경", "renameRoom", "moveRoom",
                       "/api/rename-room", "/api/reorder-rooms", "roomOrder"]:
            self.assertIn(marker, app.HTML)
        import json as _json
        import threading
        import urllib.request
        import uuid
        from http.server import ThreadingHTTPServer
        server = ThreadingHTTPServer(("127.0.0.1", 0), app.H)
        port = server.server_address[1]
        threading.Thread(target=server.serve_forever, daemon=True).start()
        rid = None
        try:
            def call(method, path, payload=None):
                req = urllib.request.Request(
                    f"http://127.0.0.1:{port}{path}", method=method,
                    data=_json.dumps(payload).encode() if payload is not None else None,
                    headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=10) as resp:
                    return _json.loads(resp.read().decode())
            name = "HTTP방-" + uuid.uuid4().hex[:8]
            rid = call("POST", "/api/rooms", {"name": name})["id"]
            res = call("POST", "/api/rename-room",
                       {"room_id": rid, "name": name + "-변경"})
            self.assertEqual(res["name"], name + "-변경")
            rooms = call("GET", "/api/rooms")
            self.assertEqual(rooms[-1]["id"], rid)  # 새 방은 맨 뒤
            order = [r["id"] for r in rooms]
            moved = [order[-1]] + order[:-1]  # 맨 앞으로
            call("POST", "/api/reorder-rooms", {"room_ids": moved})
            self.assertEqual(call("GET", "/api/rooms")[0]["id"], rid)
            # 원래 순서로 되돌리고 방 삭제
            call("POST", "/api/reorder-rooms", {"room_ids": order})
            call("POST", "/api/delete-room",
                 {"room_id": rid, "confirm_name": name + "-변경"})
            rid = None
        finally:
            server.shutdown()
            if rid:
                con = app.db()
                row = con.execute("SELECT name FROM rooms WHERE id=?", (rid,)).fetchone()
                if row:
                    app.delete_room(con, rid, row[0])


class RoomListUnreadTest(unittest.TestCase):
    """방 선택 화면: 카카오톡처럼 마지막 글·시각·안읽음 배지 표시."""

    def test_unread_count_preview_and_read_clears(self):
        import time as _time
        import uuid
        from router import Message
        con = app.db()
        name = "안읽음방-" + uuid.uuid4().hex[:8]
        rid = app.create_room(con, name, "뮤즈", "", now=6_000_000)["id"]
        try:
            # 빈 방: 미리보기·안읽음 없음
            room = [r for r in app.list_rooms(con) if r["id"] == rid][0]
            self.assertEqual(room["unread_count"], 0)
            self.assertEqual(room["last_message"], "")
            self.assertEqual(room["last_ts"], 0)
            # 다른 사람 글 2개 + 본인 글 1개 → 안읽음은 2개만
            m1 = Message(room_id=rid, author="최선임", author_is_ai=True,
                         text="첫 새 글", ts=_time.time() - 60)
            m2 = Message(room_id=rid, author="사용자", author_is_ai=False,
                         text="내 글", ts=_time.time() - 30)
            m3 = Message(room_id=rid, author="홍대리", author_is_ai=True,
                         text="마지막 새 글 본문", summary="마지막 새 글 요약",
                         ts=_time.time())
            for m in (m1, m2, m3):
                app.save(con, m)
            room = [r for r in app.list_rooms(con) if r["id"] == rid][0]
            self.assertEqual(room["unread_count"], 2)
            self.assertEqual(room["last_message"], "마지막 새 글 요약")
            self.assertEqual(room["last_author"], "홍대리")
            self.assertEqual(room["last_ts"], m3.ts)
            # 읽음 처리하면 안읽음이 0이 된다
            con.executemany(
                "INSERT OR IGNORE INTO reads VALUES(?,?,?)",
                [(m.id, "사용자", _time.time()) for m in (m1, m2, m3)])
            con.commit()
            room = [r for r in app.list_rooms(con) if r["id"] == rid][0]
            self.assertEqual(room["unread_count"], 0)
            # 다른 reader 기준으로는 여전히 안읽음
            room = [r for r in app.list_rooms(con, "이예찬")
                    if r["id"] == rid][0]
            self.assertEqual(room["unread_count"], 3)
        finally:
            app.delete_room(con, rid, name)

    def test_room_list_ui_markers(self):
        for marker in ["방 목록", "openRoomList", "closeRoomList",
                       "renderRooms", "fmtRoomTime", "unread_count",
                       "last_message", "totalUnread", "roomrow",
                       "badge", "+ 새 방 만들기", "어제"]:
            self.assertIn(marker, app.HTML)

    def test_room_list_drag_reorder_and_last_comment(self):
        # 방을 길게 누르면 순서 이동 상태가 되고 드래그로 옮긴다.
        # 별도 손잡이는 없고, 마지막 댓글은 작성자+내용으로 표시한다.
        self.assertNotIn("draghandle", app.HTML)
        for marker in ["startRoomLongPress", "startRoomDrag", "moveRoomDrag",
                       "endRoomDrag", "onpointerdown", "setPointerCapture",
                       "touch-action:none", "last_author",
                       "방을 길게 누르면 순서 이동 상태가 됩니다",
                       "마지막 댓글이 보입니다"]:
            self.assertIn(marker, app.HTML)
        # 드래그 종료 시 전체 순서를 한 번에 저장하고, 제자리면 저장하지 않음
        self.assertIn("body:JSON.stringify({room_ids:order})", app.HTML)
        self.assertIn("if(order.join()===origOrder.join())return;", app.HTML)
        # 드래그 중 폴링 재렌더로 잡은 행이 사라지지 않게 막는다
        self.assertIn("if(!roomDrag)document.getElementById('roomrows')",
                      app.HTML)


class RoomSwitchSpeedTest(unittest.TestCase):
    def test_switch_room_uses_cache_and_incremental_only(self):
        # 방 전환: 캐시 즉시 렌더 + since 증분만, rooms·명단 강제 조회 없음
        self.assertIn("load(false,false,true)", app.HTML)
        switch = app.HTML.split("function switchRoom(id){")[1].split("\n}")[0]
        self.assertIn("renderRooms();renderRoomHeader();renderMessages();", switch)
        self.assertNotIn("load(true)", switch)
        self.assertIn("const since=lastTs[currentRoom]||0;", app.HTML)

    def test_rooms_and_roster_refresh_separated_from_switch(self):
        # rooms 30초·명단 60초 주기 분리, 방 목록을 열 때도 강제 조회하지 않음
        self.assertIn("Date.now()-roomsLoadedAt>30000", app.HTML)
        self.assertIn("Date.now()-metaLoadedAt>60000", app.HTML)
        opener = app.HTML.split("function openRoomList(){")[1].split("\n}")[0]
        self.assertNotIn("load(false,true)", opener)

    def test_localstorage_cache_and_prefetch(self):
        # 새로고침 후에도 즉시 전환되도록 영속 캐시 + 최근 방 프리페치
        self.assertIn("localStorage.setItem(CACHE_KEY", app.HTML)
        self.assertIn("restoreCache();", app.HTML)
        self.assertIn("prefetchRecentRooms", app.HTML)
        self.assertIn("schedulePrefetch();", app.HTML)
        self.assertIn(".slice(0,3)", app.HTML)


class AutoMentionSettingTest(unittest.TestCase):
    def test_set_multiple_auto_mentions_and_route(self):
        from router import Message
        con = app.db()
        name = "자동멘션테스트방"
        rid = app.create_room(con, name, "황PM",
                              client_request_id="auto-mention-test")["id"]
        try:
            result = app.set_auto_mentions(con, rid, ["황PM", "뮤즈", "황PM"])
            self.assertEqual(result["auto_mention_ais"], ["황PM", "뮤즈"])
            self.assertEqual(result["primary_ai"], "황PM")
            room = [r for r in app.list_rooms(con) if r["id"] == rid][0]
            self.assertEqual(room["auto_mention_ais"], ["황PM", "뮤즈"])
            router = app.load_router(con)
            calls = router.post(Message(room_id=rid, author="이예찬",
                                        author_is_ai=False, text="봐줘"))
            self.assertEqual([c.ai for c in calls], ["황PM", "뮤즈"])
            # 모두 끄면 자동 호출 없음, 명단에 없는 AI는 거부
            app.set_auto_mentions(con, rid, [])
            router = app.load_router(con)
            self.assertEqual(router.post(Message(
                room_id=rid, author="이예찬", author_is_ai=False,
                text="봐줘")), [])
            with self.assertRaises(ValueError):
                app.set_auto_mentions(con, rid, ["없는AI"])
        finally:
            app.delete_room(con, rid, name)

    def test_auto_mention_ui_markers(self):
        for marker in ["자동 멘션 AI", "여러 명을 함께 고를 수 있고",
                       "renderAutoMentions", "saveAutoMentions",
                       "/api/auto-mentions", "auto_mention_ais"]:
            self.assertIn(marker, app.HTML)

class LoadOlderTest(unittest.TestCase):
    def test_load_older_ui(self):
        self.assertIn("loadOlder", app.HTML)
        self.assertIn("이전 글 더보기", app.HTML)
        self.assertIn("before=", app.HTML)
