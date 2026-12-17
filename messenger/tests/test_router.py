import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from adapters import EchoAdapter, ManualAdapter
from router import Message, Room, Router, approval_reasons


def make_router():
    r = Router(max_ai_turns=2)
    r.add_room(Room(id="dev", name="개발", primary_ai="뮤즈",
                    members={"뮤즈", "홍대리AI", "최선임AI"}))
    return r


class RouterTest(unittest.TestCase):
    def test_human_no_mention_calls_primary_only(self):
        calls = make_router().post(Message("dev", "사용자", False, "이거 봐줘"))
        self.assertEqual([(c.ai, c.reason) for c in calls], [("뮤즈", "primary")])

    def test_mention_calls_only_mentioned(self):
        calls = make_router().post(
            Message("dev", "사용자", False, "@최선임AI 이 부분 확인해줘"))
        self.assertEqual([c.ai for c in calls], ["최선임AI"])

    def test_at_all_reduced_to_primary(self):
        calls = make_router().post(Message("dev", "사용자", False, "@all 공지"))
        self.assertEqual([c.ai for c in calls], ["뮤즈"])

    def test_ai_message_without_mention_calls_nobody(self):
        calls = make_router().post(Message("dev", "뮤즈", True, "작업 완료"))
        self.assertEqual(calls, [])

    def test_turn_limit_stops_pingpong(self):
        r = make_router()
        r.post(Message("dev", "사용자", False, "시작"))
        c1 = r.post(Message("dev", "뮤즈", True, "@홍대리AI 의견?"))
        c2 = r.post(Message("dev", "홍대리AI", True, "@뮤즈 반박"))
        c3 = r.post(Message("dev", "뮤즈", True, "@홍대리AI 다시"))
        self.assertEqual([c.ai for c in c1], ["홍대리AI"])
        self.assertEqual([c.ai for c in c2], ["뮤즈"])
        self.assertEqual(c3, [])  # 사람 개입 없이 2턴 초과 → 중단

    def test_human_resets_turn_limit(self):
        r = make_router()
        for i in range(3):
            r.post(Message("dev", "뮤즈", True, "@홍대리AI x"))
        r.post(Message("dev", "사용자", False, "계속해"))
        calls = r.post(Message("dev", "뮤즈", True, "@홍대리AI y"))
        self.assertEqual([c.ai for c in calls], ["홍대리AI"])

    def test_risky_action_needs_approval(self):
        calls = make_router().post(
            Message("dev", "사용자", False, "이 파일 삭제해줘"))
        self.assertTrue(calls[0].needs_approval)

    def test_approval_scope_covers_external_state_changes(self):
        cases = {
            "고객에게 메일 발송해줘": "외부 발송",
            "이메일로 보고서 보내줘": "외부 발송",
            "공용 시트 값 수정해줘": "공용 데이터 수정",
            "캘린더 일정 추가해줘": "공용 데이터 수정",
            "스프레드시트 행 삭제해줘": "공용 데이터 수정",
            "이거 결제해줘": "결제·금전",
            "환불 처리해줘": "결제·금전",
            "비밀번호 재설정해줘": "계정·권한·보안",
            "편집 권한 부여해줘": "계정·권한·보안",
            "운영 서버에 배포해줘": "배포·운영",
            "신청서 제출해줘": "외부 제출·약속",
            "please update the calendar event": "공용 데이터 수정",
            "send the email": "외부 발송",
        }
        for text, category in cases.items():
            with self.subTest(text=text):
                self.assertIn(category, approval_reasons(text))

    def test_routine_work_needs_no_approval(self):
        for text in ("메일 확인해줘", "시트 읽어서 요약해줘",
                     "캘린더 일정 알려줘", "코드 수정해줘",
                     "이미지 첨부 기능 개발해줘", "삭제 버튼 만들어줘",
                     "위험 행동 - 사람 승인 필요 의 범위를 크게 넓혀줘",
                     "메일발송이나 시트 캘린더 수정이 아닌 이상 승인을 받지 않아도 돼"):
            with self.subTest(text=text):
                self.assertEqual(approval_reasons(text), ())

    def test_call_carries_approval_reasons(self):
        calls = make_router().post(
            Message("dev", "사용자", False, "시트 수정하고 메일 발송해줘"))
        self.assertTrue(calls[0].needs_approval)
        self.assertIn("공용 데이터 수정", calls[0].approval_reasons)
        self.assertIn("외부 발송", calls[0].approval_reasons)

    def test_report_card_separates_summary_detail(self):
        r = make_router()
        r.post(Message("dev", "뮤즈", True, "긴 기술 논의",
                       summary="결론: 라우터 채택", detail="근거 로그..."))
        card = r.report_card("dev")[0]
        self.assertEqual(card["summary"], "결론: 라우터 채택")
        self.assertEqual(card["detail"], "근거 로그...")

    def test_manual_adapter_queues_until_poll(self):
        r = make_router()
        calls = r.post(Message("dev", "사용자", False, "부탁해"))
        adapter = ManualAdapter("뮤즈")
        self.assertIsNone(adapter.deliver(calls[0]))
        self.assertEqual(len(adapter.poll()), 1)
        self.assertEqual(adapter.poll(), [])

    def test_echo_adapter_replies_with_summary(self):
        r = make_router()
        calls = r.post(Message("dev", "사용자", False, "@홍대리AI 봐줘"))
        reply = EchoAdapter("홍대리AI").deliver(calls[0])
        self.assertTrue(reply.author_is_ai)
        self.assertIn("확인", reply.summary)


if __name__ == "__main__":
    unittest.main()


class ApprovalLooseningTest(unittest.TestCase):
    def test_opinion_report_and_feature_talk_need_no_approval(self):
        for text in (
            "슬랙 대비 불편한 점 — 수정·삭제 및 이모지 리액션, 검색 및 파일 첨부",
            "개선 의견: 발송·삭제 단어만으로 승인 대기가 뜨는 오탐 완화",
            "배포 완료했습니다. 테스트 글은 삭제해서 정리했습니다.",
            "각방에 공지를 등록할 수 있게 해줘",
            "누가 읽었는지 확인가능하게 해줘",
            "방금 글들에 승인이 필요한 이유가 뭐지? 승인 해당사항을 더 여유있게 풀어",
        ):
            with self.subTest(text=text):
                self.assertEqual(approval_reasons(text), ())


class AutoMentionTest(unittest.TestCase):
    def _router(self, auto):
        r = Router()
        r.add_room(Room(id="dev", name="개발", primary_ai="황PM",
                        members={"뮤즈", "황PM", "최선임", "문대리"},
                        auto_mention_ais=auto))
        return r

    def test_multiple_auto_mentions_called_without_mention(self):
        calls = self._router(["황PM", "뮤즈"]).post(
            Message("dev", "이예찬", False, "이거 봐줘"))
        self.assertEqual([c.ai for c in calls], ["황PM", "뮤즈"])
        self.assertTrue(all(c.reason == "auto_mention" for c in calls))

    def test_explicit_mention_narrows_to_that_ai(self):
        calls = self._router(["황PM", "뮤즈"]).post(
            Message("dev", "이예찬", False, "@최선임 이거 봐줘"))
        self.assertEqual([c.ai for c in calls], ["최선임"])

    def test_empty_auto_mentions_means_no_auto_call(self):
        calls = self._router([]).post(
            Message("dev", "이예찬", False, "이거 봐줘"))
        self.assertEqual(calls, [])

    def test_ai_post_does_not_trigger_auto_mentions(self):
        calls = self._router(["황PM", "뮤즈"]).post(
            Message("dev", "최선임", True, "보고합니다"))
        self.assertEqual(calls, [])
