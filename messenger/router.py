"""AI 메신저 이벤트 라우터 코어 (로컬 초안).

합의 방향(2026-12-13 가온누리 스레드):
- 중앙 이벤트 라우터 + AI별 어댑터
- 방마다 자동 멘션 AI를 여러 명 설정 가능(미설정 시 주담당 1명), 다른 AI는 멘션될 때만 호출
- summary(사용자용 보고) / detail(기술 논의) 분리
- AI 간 자동 응답 턴 제한으로 무한 핑퐁 방지
- 삭제·발송·결제뿐 아니라 메일 발송, 시트·캘린더 등 공용 데이터 수정,
  권한·보안 변경, 배포·운영 조치, 외부 제출·예약·계약처럼 외부 상태를
  바꾸거나 되돌리기 어려운 행동은 사람 승인 후 실행
- 조회·읽기·코드 수정·기능 개발 같은 일상 작업은 승인 없이 진행

표준 라이브러리만 사용한다. 실제 AI 호출은 어댑터가 담당하며,
이 코어는 "누구를, 어떤 컨텍스트로 호출할지"만 결정한다.
호출 대상이 없으면 아무것도 실행하지 않으므로 평소 토큰 소모가 없다.
"""
from __future__ import annotations

import re
import time
import uuid
from dataclasses import dataclass, field

# 사람 승인이 필요한 행동 (한/영). 단순 키워드 나열이 아니라
# "대상 + 행동" 조합으로 판정해, 조회·읽기·코드 수정·기능 개발 같은
# 일상 작업이 승인 대기로 잡히지 않게 한다.
# (카테고리, 정규식) — 카테고리는 승인 사유로 그대로 노출된다.
RISKY_PATTERNS: tuple[tuple[str, str], ...] = (
    # 메일·메시지 등 외부로 나가는 발송/게시 (실행 지시일 때만)
    ("외부 발송", r"(메일|이메일|문자|카톡|카카오톡|슬랙|쪽지)\s*(을|를|으로)?\s*[^.]{0,12}?(발송|전송|보내|게시|올려)(해(?!서|ㅆ)|하고|해줘|해주세요|부탁|줘|주세요)"),
    ("외부 발송", r"(발송|전송|게시)(해줘|해주세요|해|하고)|보내\s*(줘|주세요|라)"),
    ("외부 발송", r"\b(send|submit|publish|broadcast)\b[^.]{0,20}\b(email|mail|message|report|it|this)\b"),
    # 시트·캘린더 등 공용/외부 데이터 수정 (조회·읽기·논의는 제외, 실행 지시일 때만)
    ("공용 데이터 수정", r"(시트|스프레드시트|캘린더|일정|구글\s*문서|공유\s*문서|공용\s*문서|드라이브|노션|데이터베이스|db)\s*(을|를|에|의)?\s*[^.]{0,12}?(수정|변경|추가|삭제|등록|취소|업데이트|입력|편집|이동)(해(?!서|ㅆ)|하고|해줘|해주세요|부탁|줘|주세요)"),
    ("공용 데이터 수정", r"\b(sheet|spreadsheet|calendar|event)\b[^.]{0,20}?\b(edit|update|change|add|create|delete|remove|cancel)\b"),
    ("공용 데이터 수정", r"\b(edit|update|change|add|create|delete|remove|cancel)\b[^.]{0,20}?\b(sheet|spreadsheet|calendar|event)\b"),
    # 삭제·초기화 등 되돌리기 어려운 파괴 (명사 나열·기능 논의는 제외)
    ("삭제·초기화", r"(삭제|제거|초기화|폐기|포맷|탈퇴|해지)(해(?!서|ㅆ)|하고|해줘|해주세요|하라|하세요|부탁)|(지워|지우|비워)(줘|주세요|라|세요)"),
    ("삭제·초기화", r"\b(delete|remove|erase|wipe|format|drop|destroy)\b\s+(the|this|that|all|it)\b"),
    # 결제·구매·송금 등 돈이 움직이는 행동
    ("결제·금전", r"(결제|구매|주문|환불|송금|이체|입금|출금)\s*(처리)?(해(?!서|ㅆ)|하고|해줘|해주세요|부탁)|유료\s*(결제|구독|신청)(해|해줘|해주세요)"),
    ("결제·금전", r"\b(pay|purchase|buy|checkout)\b\s+(for|the|this|it)\b|\b(refund|transfer)\b\s+(the|this|it)\b"),
    # 계정·권한·보안 변경
    ("계정·권한·보안", r"(비밀번호|패스워드)\s*(변경|재설정|초기화)(해|해줘|해주세요|부탁)?|권한\s*(부여|변경|회수|추가|삭제)(해|해줘|해주세요|부탁)?|공유\s*설정\s*(변경|수정)(해|해줘|해주세요)?|초대\s*(보내|발송)(줘|주세요|해줘)|api\s*키\s*(발급|폐기|재발급)(해|해줘|해주세요)?"),
    ("계정·권한·보안", r"\b(password|permission|access)\b[^.]{0,20}?\b(change|reset|grant|revoke)\b"),
    # 배포·운영 조치 (배포 완료·배포본 같은 보고 표현은 제외)
    ("배포·운영", r"(배포|릴리스|마이그레이션)(해(?!서|ㅆ)|하고|해줘|해주세요|부탁)|운영\s*반영(해|해줘|해주세요)|서버\s*(재시작|종료|중단)(해|해줘|해주세요)|서비스\s*(종료|중단)(해|해줘|해주세요)"),
    ("배포·운영", r"\b(deploy|release|restart|shutdown|migrate)\b\s+(the|this|it|to)\b"),
    # 외부 제출·신청·예약·계약 등 약속이 생기는 행동
    ("외부 제출·약속", r"(신청|제출|예약|가입|동의|계약|서명|업로드)(해(?!서|ㅆ)|하고|해줘|해주세요|부탁)|예약\s*(취소|변경)(해|해줘|해주세요)|신청서\s*(제출|작성)(해|해줘|해주세요)"),
    ("외부 제출·약속", r"\b(apply|book|reserve|sign|upload|register)\b\s+(for|the|this|it)\b"),
)
_RISKY_RES = tuple((cat, re.compile(pat, re.IGNORECASE)) for cat, pat in RISKY_PATTERNS)

# 하위 호환용 대표 키워드 (판정은 approval_reasons()가 담당)
RISKY_ACTIONS = ("삭제", "발송", "결제", "전송", "메일 발송", "시트 수정",
                 "캘린더 수정", "delete", "pay", "send", "submit")

# 정책 논의·의견·보고·기능 개발은 실행 지시가 아니므로 승인 대상으로 잡지 않는다.
# (예: "수정·삭제 기능이 있으면 좋겠다", "'삭제' 단어만으로 오탐이 떴다",
#  "배포 완료했습니다" 같은 글에 승인 배지가 붙던 문제를 막는다.)
_POLICY_TALK_RE = re.compile(
    r"((승인|위험\s*행동).{0,16}(범위|기준|정책|이유|완화|풀어|오탐)|승인을?\s*(받지\s*않아도|없이)|"
    r"아닌\s*이상|오탐|키워드|단어만|"
    r"(개선\s*의견|불편한\s*점|개선사항|취합)|"
    # "삭제 버튼 만들어줘"처럼 기능 자체를 개발하는 지시는 실행이 아니다
    r"(기능|버튼|화면|페이지)\s*(을|를)?\s*(개발|구현|만들|추가)|"
    r"(공지|읽음\s*확인).{0,12}(등록|기능|표시|가능하게))")


def approval_reasons(text: str) -> tuple[str, ...]:
    """사람 승인이 필요한 행동 카테고리 목록. 없으면 빈 튜플.

    조회·읽기·코드 수정·기능 개발은 어떤 패턴에도 걸리지 않는다.
    승인 정책 자체를 논의하는 글도 실행 지시가 아니므로 제외한다.
    """
    if _POLICY_TALK_RE.search(text):
        return ()
    found: list[str] = []
    for category, pattern in _RISKY_RES:
        if category not in found and pattern.search(text):
            found.append(category)
    return tuple(found)

MENTION_RE = re.compile(r"@([\w가-힣-]+)")


@dataclass
class Message:
    room_id: str
    author: str            # 사람 이름 또는 AI 이름
    author_is_ai: bool
    text: str
    summary: str = ""      # 사용자용 보고 카드에 실릴 결론
    detail: str = ""       # 기술 논의·로그 (접어서 표시)
    ts: float = field(default_factory=time.time)
    id: str = field(default_factory=lambda: uuid.uuid4().hex[:12])
    reply_to_id: str = ""      # 특정 글에 대한 답장이면 원글 id
    reply_to_author: str = ""  # 원글 작성자 (답장 대상 AI 호출 판정용)


@dataclass
class Room:
    id: str
    name: str
    primary_ai: str | None          # 주담당 AI (자동 멘션 미설정 시 기본값)
    members: set[str] = field(default_factory=set)  # 참여 AI 이름
    # 사람이 말할 때 자동으로 멘션(호출)할 AI 목록. 여러 명 중복 설정 가능.
    # None이면 미설정으로 보고 primary_ai 1명을 쓰고, 빈 목록이면 자동 호출 없음.
    auto_mention_ais: list[str] | None = None
    messages: list[Message] = field(default_factory=list)
    ai_turns_since_human: int = 0   # 사람 개입 없이 이어진 AI 응답 수


@dataclass
class Call:
    """라우터가 결정한 AI 호출 1건."""
    ai: str
    room_id: str
    reason: str                     # "mention" | "primary" | "auto_mention" | "reply"
    context: list[Message]          # 방 요약 대신 최근 메시지만 전달
    needs_approval: bool = False    # 위험 행동 포함 시 True
    approval_reasons: tuple[str, ...] = ()  # 승인 사유 카테고리


class Router:
    def __init__(self, max_ai_turns: int = 2, context_size: int = 10):
        self.rooms: dict[str, Room] = {}
        self.max_ai_turns = max_ai_turns
        self.context_size = context_size

    def add_room(self, room: Room) -> Room:
        self.rooms[room.id] = room
        return room

    def post(self, msg: Message) -> list[Call]:
        """메시지를 저장하고, 호출할 AI 목록을 돌려준다.

        - 사람이 쓴 글: 직접 멘션하면 그 AI들만, 멘션이 없으면 방에
          설정된 자동 멘션 AI 전부(미설정이면 주담당 AI 1명)
        - AI가 쓴 글: 멘션된 AI만, 단 턴 제한에 걸리면 아무도 호출하지 않음
        - '@all'은 토큰 폭주를 막기 위해 자동 멘션 AI(미설정 시 주담당) 호출로 축소한다
        """
        room = self.rooms[msg.room_id]
        room.messages.append(msg)

        if msg.author_is_ai:
            room.ai_turns_since_human += 1
        else:
            room.ai_turns_since_human = 0

        mentions = [m for m in MENTION_RE.findall(msg.text) if m in room.members]
        targets: list[tuple[str, str]] = [(m, "mention") for m in mentions]

        # 특정 글에 대한 답장이면 원글 작성 AI를 멘션 없이도 호출한다.
        # (예: 최선임 글에 답장하면 최선임이 맥락을 이어받는다)
        if (msg.reply_to_author and msg.reply_to_author in room.members
                and msg.reply_to_author not in mentions):
            targets.append((msg.reply_to_author, "reply"))

        # 자동 멘션 대상: 명시 설정이 있으면 그 목록(빈 목록=없음),
        # 미설정이면 기존 동작대로 주담당 1명.
        if room.auto_mention_ais is None:
            auto = [room.primary_ai] if room.primary_ai else []
            auto_reason = "primary"
        else:
            auto = list(dict.fromkeys(
                ai for ai in room.auto_mention_ais if ai in room.members))
            auto_reason = "auto_mention"

        if "@all" in msg.text and not mentions:
            for ai in auto:
                if all(t != ai for t, _ in targets):
                    targets.append((ai, auto_reason))
        elif not msg.author_is_ai and not targets:
            # 직접 멘션·답장 대상이 없을 때 자동 멘션 AI 전원을 부른다.
            # 특정 AI를 직접 멘션하면 그 AI만 불러 불필요한 중복 호출을 막는다.
            targets = [(ai, auto_reason) for ai in auto]

        # 자기 자신은 호출하지 않는다
        targets = [(ai, r) for ai, r in targets if ai != msg.author]

        # AI 간 핑퐁 방지: 사람 개입 없이 max_ai_turns를 넘기면 멈춘다
        if msg.author_is_ai and room.ai_turns_since_human > self.max_ai_turns:
            return []

        reasons = approval_reasons(msg.text)
        context = room.messages[-self.context_size:]
        return [
            Call(ai=ai, room_id=room.id, reason=reason,
                 context=context, needs_approval=bool(reasons),
                 approval_reasons=reasons)
            for ai, reason in targets
        ]

    def report_card(self, room_id: str) -> list[dict]:
        """사용자용 보고 카드: summary만 펼치고 detail은 접어 둔다."""
        room = self.rooms[room_id]
        return [
            {"author": m.author, "summary": m.summary or m.text,
             "detail": m.detail, "ts": m.ts}
            for m in room.messages
        ]
