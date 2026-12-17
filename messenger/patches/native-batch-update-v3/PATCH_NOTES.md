# 스토어 일괄 업데이트 — 네이티브 브리지 패키지

작성: 뮤즈 (2026-12-15) · 지시: 이예찬 "스토어에서 가장 중요한건 일괄 업데이트 기능이야.
웹앱에서는 폰에 설치 된 앱 여부를 판단할 수 없으니 네이티브 기능을 사용해야 할꺼야"

## 결론 먼저

- 말씀대로 웹앱/PWA는 설치 여부·설치 버전을 알 수 없습니다. 그래서
  **네이티브 껍데기 앱(WebView + JS 브리지)** 을 만들고, 스토어 화면(웹)은
  브리지가 있을 때만 실제 설치 버전 기준으로 판단하도록 패치했습니다.
- **완전 무인 일괄 설치는 일반 앱 권한으로 불가능합니다.** Android 정책상
  시스템 설치 확인 화면이 뜹니다. 이 패키지는 다운로드·검증·설치 큐를
  한 번에 처리해 확인만 누르면 되게 했고(API 29+ multi-package 세션으로
  한 번에 커밋), 무인 설치가 꼭 필요하면 기기 소유자(Device Owner)/
  전용 기기 구성이 별도로 필요합니다.

## 현재 상태 실측 (2026-12-15)

- 공용본 sw.js v17, appstore.js 라이브본을 기준으로 패치했습니다.
- 스토어 카탈로그(API v2 catalog) 공개 목록 6개 중 안드로이드 3개:
  오늘현황 위젯 `com.gaonnuri.todaywidget` 2.19,
  자동 올림 `com.gaonnuri.bgsync` 1.5,
  통화통합 `com.gaonnuri.callhub` 1.8.3.
  패키지명·버전은 이미 카탈로그에 있어 바로 쓸 수 있습니다.
- 공개(비로그인) 목록에서는 fileId가 숨겨져 있어, 일괄 업데이트 실행에는
  앱스토어 로그인 토큰이 있는 상태(또는 카탈로그 정책 변경)가 필요합니다.
  주소가 없으면 웹이 어떤 앱이 막혔는지 이름으로 알려 줍니다.

## 구성

### web/ — 공용본 패치 (최선임 반영 대상)

- `appstore.js` / `appstore.css`: 라이브본 + 일괄 업데이트 추가분.
  `.diff` 파일로 변경분만 대조 가능. sw.js 캐시 버전은 반영 시 +1 필요.
- 동작:
  - 네이티브 앱 안: 타일에 `설치버전 → 새버전` / `미설치` / `최신` 표시,
    빨간 점은 실제 설치 기준, 배너에 **"모두 업데이트 N개"** 버튼.
  - 상세 시트: 설치 상태 문구 + "지금 업데이트/지금 설치" 버튼.
  - 웹앱/PWA: 기존 동작 그대로 + "일괄 업데이트는 네이티브 앱에서만" 안내.
  - 설치 완료 이벤트를 받으면 설치 상태를 다시 읽어 배지 갱신.
  - 화면 복귀(설치 화면에서 돌아옴) 시에도 설치 상태 재확인.
- 기존 기능 제거 없음: 탭/그리드/배지/상세/다운로드/링크 복사/폴백 유지.
  (다운로드 주소에 `confirm=t`만 추가 — Drive 큰 파일 안내 페이지 회피)

### android/ — 네이티브 껍데기 소스 (빌드·서명 필요)

- `com.gaonnuri.aimessenger`, minSdk 26, targetSdk 34, 외부 의존성 없음.
- WebView로 기존 메신저 웹을 그대로 열고(사진 첨부 파일 선택 포함),
  `window.GaonnuriNative` 브리지 제공:
  - `getInstalledApps(json)` — PackageManager로 설치 여부·versionName·versionCode
  - `installApps(json)` — APK 일괄 다운로드 → PK 매직/SHA-256 검증 →
    PackageInstaller 설치 (API 29+ multi-package, 그 아래 순차)
  - `canInstall()` / `openInstallSettings()` — 설치 허용 확인·설정 이동
- 보안: 설치 요청 패키지명 형식 + 다운로드 호스트 화이트리스트
  (drive/docs/googleusercontent/github/메신저 호스트)만 허용.
  메신저 호스트 밖 링크는 기본 브라우저로 엽니다.
- Android 11+ 패키지 가시성: 매니페스트 `<queries>`에 현재 안드로이드
  앱 3개 + 자기 자신 + 런처 인텐트 등록. **새 안드로이드 앱이 스토어에
  추가되면 패키지명을 `<queries>`에도 추가**해야 설치 여부를 볼 수 있습니다.

### 카탈로그(앱목록)에 추가하면 좋은 필드

- `versionCode` (숫자): 있으면 versionName 문자열보다 우선 비교합니다.
  지금은 없어도 versionName 비교로 동작합니다.
- `sha256`: 있으면 다운로드 후 검증합니다. 없으면 검증 없이 설치합니다.
- `apkUrl`: Drive fileId 대신 직접 APK 주소가 있으면 우선 사용합니다.

## 검증

- `node --check web/appstore.js` 통과.
- `node tests/test_native_batch.js` — 7/7 통과
  (웹 폴백, update/latest/미설치 판정, 큐 선별, versionCode 우선,
  다운그레이드 방지, apkUrl 우선순위, 완료 이벤트 처리).
- **미검증**: 이 환경에는 Java/Android SDK가 없어 APK 빌드와 실기기
  설치 흐름은 확인하지 못했습니다. 테스트랩(황PM)에서 빌드·서명 후
  실기기(또는 가상 Android)에서 아래를 확인해야 합니다.
  1. 설치 허용(출처를 알 수 없는 앱) → 모두 업데이트 → 시스템 확인 → 완료 배지 소멸
  2. 미설치 앱 개별 설치, 최신 앱은 큐 제외
  3. 사진 첨부, 외부 링크, 뒤로가기 등 기존 메신저 기능 회귀 없음
  4. Drive fileId 다운로드가 실제 APK로 내려오는지 (HTML 안내 페이지 아님)

## 남은 일 / 담당 제안

1. 최선임: web 패치 공용본 반영 + sw.js 버전업 배포.
2. 황PM/테스트랩: android 소스 빌드·서명·실기기 검수. 서명키는 저장소 밖 보관.
3. 스토어 카탈로그: 안드로이드 앱에 versionCode·sha256 채우기,
   네이티브 메신저 앱 자체도 카탈로그에 등록하면 자기 업데이트까지 일괄 처리 가능.
4. 무인 설치가 필요하면 Device Owner 구성 여부를 별도 결정.

## 추가 지시 반영 (2026-12-15): 앱 더보기를 방 선택 화면으로

- 지시: "대화창은 깔끔하게 비워놓고 앱더보기는 방선택 화면에 넣도록 하자"
- `web/index.html`: 대화창 하단 탭바(채팅|앱) 제거, 앱 섹션을 방 선택
  화면(`#roomsPanel`) 안, 방 목록·새 방 만들기 아래로 이동.
  방 선택 화면 전체가 스크롤되고 상단 바는 고정(sticky)됩니다.
- `web/appstore.js`: 탭 전환 로직을 방 선택 화면 열림 감지(MutationObserver)로
  교체 — 화면을 열 때 카탈로그·설치 상태를 새로 읽고, 닫으면 상세 시트도 닫힙니다.
  `AIStore.showTab("apps")` 호환 유지(방 선택 화면 열고 앱 섹션으로 스크롤).
- 새 버전 빨간 점은 방 선택 화면의 "앱(더보기)" 제목 옆에 표시됩니다.
  대화창에는 아무것도 남기지 않았습니다.
- 검증: 인라인 스크립트·appstore.js 문법 검사, 기존 테스트 7/7,
  탭바 제거·앱 섹션 위치·id 중복 없음 정적 검사 통과.
  실화면 스크롤/시트 겹침은 배포 후 황PM 검수 필요.
- 재현: `patch_web.py` → `patch_rooms.py` 순서로 실행.

## 황PM 검수 반영 v2 (2026-12-15)

검수 보고(Code.gs v20·sw.js v19, 네이티브 가상 Android) 지적 1~4 반영:

1. **컴파일 오류 2곳 수정**: `setMultiPackage(true)` → `setMultiPackage()`,
   `"($fails개)"` → `"(${fails}개)"` (2곳).
2. **설치 상태 화면 미반영(핵심 결함) 수정**: 원인은 `refreshNative()` 뒤
   `render()` 누락이 아니라, `render()` 직후 호출되는 `updateDots()`가
   타일 버전 글자를 네이티브 상태 없이 버전만으로 덮어쓴 것이었다.
   타일 글자 규칙을 `tileVersionText()` 하나로 통일해 render/updateDots가
   같은 값을 쓰게 했고, 캐시로 첫 화면을 그릴 때도 `refreshNative()`를
   먼저 실행한다. 회귀 테스트 추가(미설치 표시·updateDots·배너).
3. **멀티패키지 완료 콜백**: 부모 세션 커밋 콜백 1회 기준으로
   `InstallTracker.begin(if (multiPackage) 1 else items.size)`.
4. **`<queries>`에 `kr.gaonnuri.gyeryongalert`(계룡알림) 추가**,
   네이티브 앱 안에서는 PWA 설치 버튼(📲) 숨김(appstore.js에서 감시),
   미로그인 시 일괄 업데이트 전 앱스토어 로그인 안내 문구 추가.
   **앱 추가 시 매니페스트 `<queries>`도 함께 갱신할 것.**

- 검증: `node --check web/appstore.js`, `node tests/test_native_batch.js`
  11/11 통과(기존 7 + 회귀 4). 이 환경에는 Java/Android SDK가 없어
  APK 빌드·가상 Android 재검증은 황PM 테스트랩 필요.
- **최선임 반영 시 주의**: `web/index.html`은 sw v17 기준 구본이므로
  공용본(v19)에 덮어쓰지 말 것. 이번 수정은 `web/appstore.js`만
  공용본에 반영하고 sw.js 버전을 올리면 된다.
- 미반영(결정/권한 필요): 네이티브 앱 자체 카탈로그 등록
  (`com.gaonnuri.aimessenger`), 배포 APK Drive `anyoneWithLink` 유지 여부
  — 이예찬·최선임 결정 후 처리.

## 실기기 설치 실패 수정 v3 (2026-12-15)

- 배경: 김순희님 실기기에서 `계룡알림 1.1.4 → 1.1.5` 업데이트 판정·배너는
  정상이었으나 설치가 `APK 파일이 아닙니다`로 실패. 원인(황PM 규명):
  배포 APK가 비공개(지정 계정 공유)라 인증 없는 Drive 직접 다운로드에
  Google 로그인 HTML이 내려옴.
- 해결: `anyoneWithLink` 공개 없이 기존 앱스토어 백엔드 중계 사용
  (최선임 확인 규격).
  1. `web/appstore.js`: 일괄/개별 설치 큐에 `storeApi`, `token`
     (`sw2_token`), `device`(`sw_device`, 없으면 생성·저장), `appId`,
     `fileId`를 함께 전달. 토큰이 없으면 설치를 시작하지 않고
     '가온누리 앱스토어 열기' 로그인 안내. 큐의 `url`은 직접 APK 주소
     (`apkUrl` 또는 `.apk` url)가 있을 때만 fallback으로 채우며,
     Drive 직접 주소는 더 이상 큐에 넣지 않음.
  2. `MainActivity.kt`: `STORE_API`에 `POST text/plain;charset=utf-8`
     `{"action":"download","appId","file_id","token","device","chunk":"0"}`
     로 청크를 받아(`more=true`면 1,2,... 최대 200) base64 디코딩·조립,
     전체 크기 대조, PK 매직 + `sha256`(카탈로그 값 우선, 없으면 서버
     응답값) 검증 후 기존 PackageInstaller 흐름으로 설치.
     Apps Script 302 리다이렉트는 직접 처리(301/302/303은 GET 전환,
     307/308은 재POST). 중계 호스트는 `script.google.com`으로 고정하고
     토큰은 로그에 남기지 않음. 중계 정보가 없을 때만 기존 직접 주소
     fallback(호스트 화이트리스트 유지).
- 기존 기능 대조: 설치 판정·빨간 점·배너·타일 글자·상세 시트·개별/일괄
  설치·멀티패키지 콜백·`<queries>`·PWA 버튼 숨김·사진 첨부·외부 링크·
  뒤로가기 모두 v2 그대로. 바뀐 것은 다운로드 경로뿐.
  이 패키지에는 `web/index.html`·`appstore.css`를 넣지 않았다(v2 이후
  변경 없음, 공용본 덮어쓰기 방지). 최선임 반영 대상은
  `web/appstore.js`만 + sw.js 버전업.
- 검증: `node --check web/appstore.js`, `node tests/test_native_batch.js`
  13/13 통과(기존 11 + v3 큐/중계 정적 검사 2).
  **미검증**: 이 환경에는 Java/Android SDK가 없어 APK 빌드와 실기기
  설치는 확인하지 못했다. 황PM 테스트랩 빌드·검수 후 실기기에서
  계룡알림 모두 업데이트 설치 확인 필요. 앱스토어 로그인 토큰이
  WebView와 같은 저장소에 있어야 한다(같은 호스트라 공유됨).
