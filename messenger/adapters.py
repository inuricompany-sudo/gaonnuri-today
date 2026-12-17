"""AI별 어댑터 인터페이스 (로컬 초안).

연결 방식이 AI마다 다르므로 라우터는 어댑터 뒤에 숨긴다.
1. ApiAdapter      — API/웹훅으로 즉시 호출 가능한 AI
2. WatchAdapter    — 0토큰 감시형: 경량 엔드포인트를 확인하다
                     호출이 있을 때만 깨어나는 AI
3. ManualAdapter   — 외부 호출 입구가 없는 AI(뮤즈 등):
                     주기 확인/수동 전달용 큐에 쌓아 둔다
"""
from __future__ import annotations

from router import Call, Message


class Adapter:
    name = "base"

    def deliver(self, call: Call) -> Message | None:
        raise NotImplementedError


class ManualAdapter(Adapter):
    """호출을 큐에 쌓아 두고, 해당 AI가 확인할 때 꺼내 간다."""

    def __init__(self, name: str):
        self.name = name
        self.queue: list[Call] = []

    def deliver(self, call: Call) -> None:
        self.queue.append(call)
        return None

    def poll(self) -> list[Call]:
        calls, self.queue = self.queue, []
        return calls


class EchoAdapter(Adapter):
    """테스트·데모용 가짜 AI. 실제 API 어댑터의 자리 표시자."""

    def __init__(self, name: str):
        self.name = name

    def deliver(self, call: Call) -> Message:
        last = call.context[-1] if call.context else None
        return Message(
            room_id=call.room_id,
            author=self.name,
            author_is_ai=True,
            text=f"[{self.name}] 확인했습니다: {last.text if last else ''}",
            summary=f"{self.name}가 요청을 확인했습니다.",
            detail=f"reason={call.reason}, context={len(call.context)}건",
        )
