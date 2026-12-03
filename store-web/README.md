# 가온누리 앱스토어 (웹) — `store-web/`

설치 없이 브라우저에서 여는 앱스토어입니다. **정적 페이지**(GitHub Pages)라 구글 로그인 상태와 무관하게 열립니다.

- 주소: https://inuricompany-sudo.github.io/gaonnuri-today/store-web/
- 2026-12-01 · 탄야깐 작성 (REQ-024 웹버전을 Apps Script HTML Service → 정적 페이지로 옮김)

## 왜 옮겼나
기존 웹버전은 Apps Script HTML Service(`script.google.com/macros/u/1/s/…`)였는데, 브라우저에 구글 계정이 여러 개
로그인돼 있으면 **"현재 파일을 열 수 없습니다"** 오류가 났습니다(구글 다중 로그인 세션 충돌).
정적 페이지는 그 문제가 없고, 서버는 기존 `앱스토어_API` 를 그대로 부릅니다.

## 구조
| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면·기능 전부(외부 라이브러리 없음, 단일 파일) |
| `manifest.json` | 홈 화면 추가(PWA)용 |
| `icon.svg` | 아이콘 |

백엔드는 **`가온누리 앱스토어 API v2`**(Apps Script · 실행 `inuricompany@gmail.com` · 액세스 모든 사용자)입니다.
- exec: `https://script.google.com/macros/s/AKfycbwukThNgnGgpAM-91RqWtvXfcYXHhFOiw1lCjjD79NjhCbfqL0EGpffzVp_iEQd61UFWg/exec`
- 프로젝트 ID: `1SX3E6v7f1utiUAho0CNTjyZBVFEj_tG1X-1u5rSxlVneo5dMsXWgkCnZ`
- `action`: `status` / `auth` / `verify` / `catalog` / `download` / `changePw`
- 2026-12-01: youjinyena2 소유의 옛 `앱스토어_API`가 응답을 멈춰(55초 타임아웃) 새 백엔드로 교체했습니다.

## 서버 호출 방식 (CORS)
```
POST {API}
Content-Type: text/plain;charset=utf-8      ← JSON content-type 은 preflight 로 막힌다
body: {"action":"catalog","token":"…"}

→ 302 (access-control-allow-origin: *)
→ https://script.googleusercontent.com/… (200, access-control-allow-origin: *)
```
브라우저가 302 를 따라 GET 으로 바꿔 부르므로 `redirect:'follow'` 로 그대로 받습니다.
`통화·문자 조치`(`/call-action/`) 웹앱과 같은 방식입니다.

## 보안
- **비밀번호를 코드·저장소에 넣지 않습니다.** 서버(ScriptProperties)에 SHA-256 해시로만 보관하고 `auth` 로 검증합니다.
  관리자 비밀번호는 role `admin`, 일반 비밀번호는 `default`로 토큰에 서명됩니다.
- 로그인하면 **30일 토큰**을 받습니다. `[자동로그인 유지]`(기본 ON)면 `localStorage`, 아니면 `sessionStorage`.
  `[로그아웃]` 버튼이 토큰을 즉시 지웁니다.
- 로그인 전 `catalog` 응답에는 `fileId`·`sha256` 이 없고(서버가 숨김) **일반노출 앱 4건만** 옵니다. 목록 상세·다운로드도 로그인 뒤에만 있습니다.
- **일반/관리자 구분(2026-12-03 REQ-037)**: 일반 비밀번호로 들어가면 `앱목록` N열(`일반노출`)이 `Y` 인 앱(오늘현황·오늘현황 위젯·자동 올림·전자서명)만 보이고, 관리자 비밀번호로 들어가면 전체가 보입니다. 서버가 응답에서 거르므로 화면 코드는 그대로입니다.
- 검색엔진 수집 방지(`noindex`).
- 5회 틀리면 서버가 10분 잠급니다.

## 기능
- 비밀번호 로그인(자동로그인 유지) → 목록: 일반 4개 / 관리자 13개(안드로이드·웹앱·PC)
- **APK/ZIP 내려받기**: 700KB 청크를 이어 붙이고 **SHA-256·크기 확인** 후 저장. 실패하면 `드라이브에서 열기`,
  앱스토어 자신은 정적 사본(`../store/GaonnuriStore_v1.4.apk`)으로도 받을 수 있습니다.
- 웹앱 [열기]·[링크 복사], 릴리스노트 [정보] 펼치기
- **[오늘 업데이트]**: 오늘 바뀐 모든 앱 요약 + **[전체 복사]**(`localStorage` 에 14일 보관, 첫 실행은 릴리스노트의 오늘 날짜로 채움)
- 설치된 앱의 버전 비교·원클릭 설치는 브라우저가 알 수 없어 **앱스토어 앱**으로 안내합니다.

## 배포
`main`·`gh-pages` 두 브랜치에 같은 내용을 둡니다(GitHub Pages 는 `gh-pages` 를 봅니다).

```bash
git add store-web && git commit -m "store-web: …" && git push origin gh-pages
git checkout main && git checkout gh-pages -- store-web && git commit -m "…" && git push origin main
```
