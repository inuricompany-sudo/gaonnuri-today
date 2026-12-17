/**
 * 방 상태(status_kind/status_label) — Code.gs enrichRooms_ 에 넣는 스니펫 (최선임 반영용)
 *
 * 왜: 프론트는 마지막 글만 보고 판정하므로, 승인 대기 글이 마지막 글이 아니면
 *     "내 승인 대기"를 놓친다. 백엔드는 messages 를 이미 읽고 있으니
 *     needs_approval=true 이고 approved=false 인 글을 방별로 세어 내려주면 정확해진다.
 * 프론트(index.html roomStatusOf)는 status_label 이 있으면 그걸 우선 쓴다.
 *
 * 적용 방법 (현재 공용본 Code.gs v20 기준, 구조가 같을 때):
 * 1) 아래 roomStatus_ 함수를 enrichRooms_ 위(또는 파일 아무 곳)에 붙여 넣는다.
 * 2) enrichRooms_ 의 srcMsgs 순회 안에서 방별 최근 글/승인 대기를 모은다:
 *
 *      if (!statusByRoom[rid]) statusByRoom[rid] = { approval: 0, recent: [] };
 *      if (bool_(row.needs_approval) && !bool_(row.approved)) statusByRoom[rid].approval++;
 *      statusByRoom[rid].recent.push({ ts: ts, author: str_(row.author || ''),
 *        text: str_(row.summary || row.text || '') });
 *
 *    (statusByRoom 선언은 lastByRoom 선언 옆에 `var statusByRoom = {};`)
 * 3) out 을 만드는 map 안에서 copy 에 붙인다:
 *
 *      var st = roomStatus_(statusByRoom[r.id]);
 *      copy.status_kind = st.kind;
 *      copy.status_label = st.label;
 *
 * 4) 웹앱 새 버전으로 배포한다. 캐시(enriched_rooms)는 20초라 곧 반영된다.
 */
function roomStatus_(info) {
  if (!info || !info.recent || !info.recent.length) return { kind: 'idle', label: '대기' };
  if (info.approval > 0) {
    return { kind: 'approval', label: '내 승인 대기' + (info.approval > 1 ? ' ' + info.approval + '건' : '') };
  }
  var recent = info.recent.slice().sort(function (a, b) { return b.ts - a.ts; });
  var last = recent[0];
  var author = String(last.author || '').trim();
  var head = String(last.text || '').slice(0, 400);
  var phase = head.match(/(검수|배포|개발|작업|수정|확인|재검증|빌드|반영|점검)\s*중/);
  if (phase) return { kind: 'working', label: (author ? author + ' ' : '') + phase[1] + ' 중' };
  if (/(착수|시작)(합니다|하겠습니다|했|했습니다)/.test(head) || /진행\s*중/.test(head)) {
    return { kind: 'working', label: (author ? author + ' ' : '') + '작업 중' };
  }
  if (/(검수|확인|재검증)\s*(부탁|요청)/.test(head)) {
    var who = head.match(/@(황PM|최선임|뮤즈|탄야깐|문대리|홍대리)/) ||
              head.match(/(황PM|최선임|뮤즈|탄야깐|문대리|홍대리)\s*(님)?[^\n]{0,20}(검수|확인|재검증)\s*(부탁|요청)/);
    return { kind: 'working', label: (who ? who[1] + ' ' : '') + '검수 대기' };
  }
  if (/(전 항목|모두|배포|반영|수정|작업|검수|확인|처리|완료)[^\n]{0,20}(완료|PASS|통과|끝났|마쳤)/i.test(head) ||
      /^(완료|확인했습니다|확인했어요)/.test(head.trim())) {
    return { kind: 'done', label: '완료' };
  }
  var ais = ['뮤즈', '황PM', '최선임', '탄야깐', '문대리', '홍대리'];
  if (author && ais.indexOf(author) < 0) return { kind: 'waiting', label: '답변 대기' };
  return { kind: 'idle', label: '대기' };
}
