# 가온누리 급여명세서 (payslip)

관리사 급여명세서를 **입력 → 미리보기 → 이미지(PNG) 저장/복사**하고, 발급 이력을 구글시트에 남기는 웹앱입니다.
2026-12-08 이예찬 님 요청("급여명세서를 관리하고 이미지로 만들어주는 프로그램")으로 탄야깐이 만들었습니다.

- 주소: https://inuricompany-sudo.github.io/gaonnuri-today/payslip/
- 화면: `index.html` · `payslip.css` · `payslip.js` · `vendor/html2canvas.min.js` (외부 CDN 없이 저장소에 포함)
- 비밀번호: 일반 `1q2w3e4r**` / 관리자 `Qawsedrf1!1` · 30일 자동로그인(서버 서명 토큰) · 5회 오류 10분 잠금

## 서버 (Apps Script)

| 항목 | 값 |
| --- | --- |
| 프로젝트 | `가온누리 급여명세서 API` (스크립트 ID `10cw9iQcda7NGlBlKq82sNo77052bm3hcfd6YPzv8bX9mR1xHmeSPnzYd`) |
| 배포(exec) | `https://script.google.com/macros/s/AKfycbyKI6ZXYK8Vw-aEulzQ4pNxfpu_PjJUvwZ8RoooHizPdJrtodjHMEYyIaJ-EP8tIxf4_w/exec` |
| 실행/액세스 | 나(inuricompany@gmail.com) / 모든 사용자 · 배포 3 (v1.0.1) |
| 소스 | 이 폴더의 `Code.gs` (배포본과 같은 내용) |

`action`: `login` · `admins` · `history.list` · `history.get` · `history.save` · `history.delete` · `meta`
호출은 다른 앱들과 같은 방식(JSON 본문, `Content-Type: text/plain`, 302 리다이렉트 그대로 따라가기)입니다.

## 시트

`가온누리 급여명세서` — `1KIsVvsgzZJjvQIdK_kzv8mP-Ll-6ijGI_e9m-vRYD5A` (inuricompany 소유, 기본 비공유)

| 탭 | 내용 |
| --- | --- |
| `급여명세서_이력` | 앱이 저장한 명세서 24열(발급ID·성명·귀속월·근무기간·총근로시간·지급/공제 항목·합계·실수령액·비고·데이터(JSON)·작성자·생성/수정시각) |
| `관리사` | 성명 자동완성 목록(142명, GaonnuriContacts.json 기준). 앱이 30분 캐시로 읽음 |
| `안내` | 위 내용 요약 |

- 발급ID는 `PS-YYMMDD-NNNN` 순번. 같은 건을 고쳐 저장하면 같은 ID로 수정됩니다.
- `귀속월`·`근무기간`·`발급ID`·`생성/수정시각` 칸은 **글자 서식**입니다(시트가 날짜로 바꾸면 9시간 어긋나므로 `Code.gs`의 `sh_()`가 서식을 박습니다).

## 계산 규칙

- 지급합계 = 기본급 + 만근수당 + 차비지원 + 연차수당 + 부가서비스
- 공제합계 = 국민연금 + 건강보험 + 요양 + 고용 + 소득세
- 실수령액 = 지급합계 − 공제합계
- 소득세 3.3% 자동 = `round(기준 × 0.033)` · 기준은 **지급합계**(기본) 또는 **부가서비스 제외** 선택, 직접 입력도 가능

## 코드를 고칠 때

1. `Code.gs`를 고친다 → 이 저장소에 push
2. Apps Script 편집기(위 스크립트 ID `/edit`)에서 코드 전체를 바꿔 붙여넣고 저장
3. `배포 > 배포 관리 > 수정 > 버전: 새 버전 > 배포` (exec 주소는 그대로)
4. 화면 파일을 고치면 `index.html`의 `?v=` 숫자를 올려 push (캐시 때문)

## 검증 (2026-12-08)

- API: 로그인·관리사 136명·이력 저장/조회/수정/삭제·로그인 없이 거부 확인
- 화면: 김성옥 샘플(기본급 440,000 · 차비 20,000 · 소득세 15,180 · 실수령 444,820) 입력 → 미리보기 일치, PNG 저장(1440px), 클립보드 복사, 이력 저장·불러오기 확인
- 스크린샷: `downloads/payslip_preview_verify.png` · 결과 PNG `downloads/급여명세서_김성옥_202612-4.png`
