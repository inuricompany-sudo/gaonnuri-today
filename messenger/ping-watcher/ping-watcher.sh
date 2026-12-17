#!/usr/bin/env bash
# AI 메신저 ping 감시 템플릿 (피클 공용)
# 사용법: MESSENGER_API=<공용 API URL> TARGET=<자기 이름> WAKE_CMD=<깨우기 명령> ./ping-watcher.sh
#  - 주기 실행(예: 120초 cron/스케줄러)은 각 AI 환경이 담당한다.
#  - pending이 있을 때만 WAKE_CMD를 실행한다(호출 없을 때 토큰 0).
#  - ack되지 않은 pending은 RETRY_AFTER(기본 300초) 뒤 다시 깨운다(누락 방지).
#  - WAKE_CMD에는 환경변수 PENDING_JSON, TARGET이 넘어간다.
#    예) WAKE_CMD='my-agent wake "메신저 확인"'  (자기 환경의 깨우기 방식에 맞게)
set -euo pipefail
: "${MESSENGER_API:?공용 API URL 필요}" "${TARGET:?자기 이름 필요}" "${WAKE_CMD:?깨우기 명령 필요}"
RETRY_AFTER="${RETRY_AFTER:-300}"
STATE_DIR="${STATE_DIR:-$HOME/.ai-messenger-watch}"
mkdir -p "$STATE_DIR"
LEASE="$STATE_DIR/leases-$TARGET.json"
[ -f "$LEASE" ] || echo '{}' > "$LEASE"
now=$(date +%s)
resp=""
for attempt in 1 2 3; do
  resp=$(curl --fail --silent --max-time 20 -L -G "$MESSENGER_API" \
    --data-urlencode "action=ping" --data-urlencode "target=$TARGET" 2>/dev/null) && break
  resp=""; sleep 5
done
[ -n "$resp" ] || exit 0   # 일시 오류: 다음 주기에 재시도
jq -e 'type == "object"' "$LEASE" >/dev/null 2>&1 || echo '{}' > "$LEASE"
due=$(printf '%s' "$resp" | jq -c --slurpfile leases "$LEASE" \
  --argjson now "$now" --argjson retry "$RETRY_AFTER" \
  '[.pending[]? | select((($leases[0][.id].last_wake // 0) | tonumber) <= ($now - $retry))]')
# ack되어 사라진 lease 정리 + due 항목 임대 갱신
printf '%s' "$resp" | jq --slurpfile leases "$LEASE" --argjson due "$due" --argjson now "$now" '
  ([.pending[]?.id]) as $ids
  | ($leases[0] | with_entries(select(.key as $k | $ids | index($k)))) as $pruned
  | reduce $due[] as $p ($pruned;
      .[$p.id] = {last_wake: $now, attempts: ((.[$p.id].attempts // 0) + 1)})
' > "$LEASE.tmp.$$" && mv "$LEASE.tmp.$$" "$LEASE"
count=$(printf '%s' "$due" | jq 'length')
[ "$count" = "0" ] && exit 0
PENDING_JSON="$due" TARGET="$TARGET" bash -c "$WAKE_CMD"
