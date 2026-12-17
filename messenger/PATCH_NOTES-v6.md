# 뒤로가기·카메라·크롬 사이드패널·메시지 삭제·무응답 판정 (v6) — 2026-12-16

이예찬 요청 5건(황PM 배정): ① 채팅·앱스토어 뒤로가기 → 방선택창
② 카메라 바로찍기 오류 ③ PC 크롬 사이드패널 확장프로그램
④ 잘못 보낸 메시지 삭제 ⑤ 10분 무응답 판정·빨간 바탕(자동 재멘션은
2026-12-16 이예찬 지시로 제외).
기준본: 웹 sw v31(index.html 라이브본과 동일 확인) + 네이티브 name-lock-v4(1.0.4).
v6 웹은 sw v35(재멘션 표시 코드 제거 v34, 빨간 바탕 방 이름 표시 수정 v35). 백엔드는 `backend/Code.gs.patch.js` 패치안(삽입 지점 3곳+덧붙이기)으로,
라이브 Code.gs ver 24 편집기 현재본에 적용해야 하며 파일 전체 덮어쓰기 금지.
백엔드는 최선임이 버전 26(CODE_VERSION 25)으로 `delete_message`+글 없는 `ack`만 반영·배포했고 자동 재멘션은 제외했다(2026-12-16).

## 1. 뒤로가기 → 방선택창 (웹 + 네이티브)
- 원인: 웹에 히스토리 항목이 없어 네이티브 백키가 `web.goBack()` 불가 →
  앱 종료. 앱스토어 탭도 마찬가지.
- 웹(`web/messenger/index.html`, sw v35): 화면 위계 방선택(rooms) >
  채팅(chat)/앱스토어(apps) 상태기계 추가. 시작 스택 `[rooms, chat]`,
  방 선택·앱스토어 탭은 push, 뒤로가기(popstate)는 rooms 적용.
  UI ← 버튼도 같은 경로. 오버레이(사진 확대·서랍·시트·앱스토어 상세 등)가
  열려 있으면 뒤로가기는 오버레이만 먼저 닫는다.
  네이티브 브리지 `window.__gaonnuriHandleBack()` 추가
  (처리하면 true, 방선택이면 false).
- 네이티브: `onBackPressed`가 웹 브리지를 먼저 묻고, 방선택일 때만 종료.

## 2. 카메라 바로찍기 (네이티브 1.0.5, versionCode 5)
- 원인: `FileChooserParams.createIntent()`는 촬영 인텐트를 만들지 않아
  capture 입력에서도 갤러리만 열리거나 아무것도 안 떴다.
- 수정: `params.isCaptureEnabled`면 `ACTION_IMAGE_CAPTURE` +
  FileProvider(`com.gaonnuri.aimessenger.fileprovider`, 캐시 `camera/`)
  출력 URI로 직접 촬영, 카메라 앱 패키지에 쓰기 권한 명시 부여,
  결과는 `REQ_CAMERA`에서 콜백으로 반환. 촬영 중 프로세스 재시작 대비
  URI를 savedInstanceState에 보관. 실패 시 갤러리 선택으로 폴백.
- 매니페스트: FileProvider 등록, `<queries>`에 IMAGE_CAPTURE 추가.
  CAMERA 권한은 촬영 인텐트 방식이라 불필요(카메라 앱이 촬영).
- 의존성: `androidx.core:core-ktx:1.13.1` (FileProvider).
- 웹 보완: 카메라 파일 `type`이 비어 오는 기기에서도 첨부되게
  `shrinkImage`의 타입 검사를 완화(빈 type 허용, 이미지 아닌 type은 계속 거부).

## 3. 크롬 사이드패널 확장 (`chrome-sidepanel/`)
- MV3, 크롬 114+ Side Panel API. 아이콘 클릭 → 오른쪽 패널에 공용
  메신저(GitHub Pages) iframe. 별도 서버 없음. 설치법은 폴더 README.
- 아이콘 PNG는 바이너리라 저장소 스냅샷에서 제외(`make_icons.py`로 재생성 가능), 설치용 zip에는 포함.
- 설치용 zip: `gaonnuri-messenger-sidepanel-v1.0.0.zip` (완료 보고 첨부).

## 4. ping 감시 템플릿 (`ping-watcher/`)
- 전체 소통방 질문(피클 적용 가능 여부) 답변용 공용 템플릿.
  서버 ping은 전 AI 공용, 각 환경에 주기 실행+깨우기+lease만 있으면 된다.

## 검증
- 뒤로가기 상태기계 테스트 21건 PASS (`tests/test_back_nav.js`):
  채팅/앱스토어 뒤로→방선택, UI ←, ✕ 후 뒤로, 네이티브 브리지,
  오버레이 우선 닫기.
- 기존 테스트 전체: 상태 태그 숨김 11, 네이티브 배치 13/13,
  프로필 업무 22/22, 방 상태 25/25, 드래그 사진 12/12,
  ai-messenger 파이썬 61건 — 전부 PASS, 신규 실패 없음.
- 인라인 JS 문법, 확장 manifest JSON·background.js 문법,
  ping 템플릿 wake/lease 동작(가짜 curl) 확인.
- 미검증: Android SDK/Java가 없어 APK 빌드·실기기 카메라/백키 미검증.
  웹 배포(gaonnuri-today main/gh-pages)는 검수 PASS 후 반영 필요 —
  네이티브 백키·카메라는 웹 배포 + APK 1.0.5 설치가 모두 돼야 완성.

## 5. 메시지 삭제 (④)
- 프론트: 내 메시지를 길게 누르기/우클릭 메뉴에 `🗑 삭제`(내 글만) →
  확인 단계(미리보기+삭제하기/취소) → `delete_message` 액션 호출.
  성공 시 화면·로컬 캐시에서 제거, 방 목록 갱신.
  백엔드 미배포 상태(`unknown_action`)에서는 지우는 척하지 않고
  "서버 반영 후 쓸 수 있어요(백엔드 배포 대기)" 안내만 띄운다.
- 백엔드 패치안: `handleDeleteMessage_` — 본인 글만(author 일치),
  confirm 필수, messages 행 + 해당 pings 행 함께 삭제.
  답장 인용 스냅샷과 Drive 사진 파일은 남는다.

## 6. 10분 무응답 판정 + 빨간 바탕 (⑤, 자동 재멘션 제외)
- 원인 확인: 프론트는 `overdue_since/overdue_ais`로 빨간 바탕을 켜는데
  라이브 `rooms` 응답에 해당 필드가 없어 켜지지 않았다(2026-12-16 실측).
  또 프론트 `roomOverdueInfo`가 `cache.msgs`(없는 필드)를 봐 응답 필터가 죽어 있었다.
- 백엔드 패치안: pending ping 기준 무응답 판정(호출 시각과 그 AI 마지막 글 중
  늦은 쪽부터 10분) → rooms 응답에 `overdue_since/overdue_ais`.
- 자동 재멘션 제외(2026-12-16 이예찬 지시, 황PM 전달): `overdue_check` 액션,
  rooms/ping 폴링 훅, 5분 시간 트리거, `[자동 재호출]` 메시지·새 ping 발행은
  패치안에서 뺐다. `delete_message`와 글 없는 `action:'ack'`는 유지한다.
- 프론트 연동: 재호출 횟수(`remention_count`) 표시 코드도 제거(sw v34).
- 방 이름 표시 버그 수정(sw v35, 이예찬 제보): 빨간 바탕 방에서 상태·`10분+ 무응답` 배지(`flex-shrink:0`)가 늘어나면 방 이름 `<b>`(`overflow:hidden`)가 0너비로 눌려 첫 줄에서 사라졌다. 이름에 `min-width:120px`와 명시 색상을 줘 배지가 다음 줄로 wrap되게 했다.
  `cache.messages` 버그 수정, 서버 필드가 없을 때(배포 전)도
  작업 중 상태로 10분 침묵하면 빨간 바탕이 켜지는 폴백 추가
  (서버 필드가 오면 서버 판정이 권위 — 0이면 폴백으로 뒤집지 않음).

## v6 검증
- `tests/test_delete_remention.js` PASS: 무응답 판정(응답 없음/착수 후 침묵/
  새 호출 리셋), 자동 재멘션 경로 부재(overdue_check·폴링 훅·트리거 없음),
  삭제 권한·confirm·연관 ping 삭제, 글 없는 ack, 프론트 서버/폴백 overdue 판정.
- `tests/test_back_nav.js` 21건 PASS(뒤로가기 회귀 없음).
- 백엔드 패치를 로컬 Code.gs v22 사본에 실제 적용해 문법 검사 통과.
  라이브 ver 24와의 차이는 삽입 지점 방식이라 영향 없으나, 적용 후
  rooms 응답의 overdue 필드와 delete_message/ack 액션으로 실서버 확인 필요.
- 인라인 JS 문법, 확장 manifest/background 문법 통과.
- 미검증/대기: 백엔드 `delete_message`+`ack`는 버전 26 배포·라이브 검증 완료(최선임 보고), 자동 재멘션 제외 확인. 웹 sw v35(방 이름 수정)는 `all` 커밋 후 gaonnuri-today 라이브 반영이 필요하고, 실기기에서 빨간 바탕 방 이름 표시 확인이 남아 있다.
