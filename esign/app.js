/* =============================================================
   가온누리 전자계약 — 원본 계약서 화면 + 원본 동일 PDF 생성
   · 화면: 원본 PDF(관리사님 계약서식) 페이지 위에 필드 오버레이
   · 제출: 원본 PDF의 4쪽을 그대로 복사(벡터)하고 입력 글자·체크·서명만 얹어 저장
     → 글자는 원본과 100% 같은 선명도, 파일은 170KB 내외, 제출 대기 1~2초
   · 공개 저장소에는 개인정보·PIN 없음(테스트는 홍길동)
   · v29: 관리자 자동로그인(localStorage) + [링크만 복사]→[문자로 보내기(sms: URI)]
   · v32: 수신자에게 보이는 모든 문구·제목에서 지사명 제거(문자 본문·안내문 복사·서명 화면)
   · v33: 종료안내문은 지사 공통 문서 — 관리자 작성 화면에서 계룡/논산 선택을 없애고,
          관리자 목록·상세에서도 종료안내문 건에는 지사 표시를 하지 않습니다.
          (관리사 계약서식은 지사별 서식이 달라 그대로 둡니다)
   · v34(2026-11-24): 상태 3단계 — 대기(작성만 함) / 발송(카톡·문자로 보냄) / 완료(서명·드라이브 저장 확인).
          관리자 목록·상세에서 [대기 ↔ 발송] 토글, 상단 필터 탭(대기·발송·완료·전체),
          보내기 전 미리보기(수신자 화면 그대로), 목록에서 삭제(확인창),
          작성 화면에 '회신받을 이메일'(선택) — 서명 완료 PDF를 그 메일로도 자동 발송.
   · v38~v41(2026-11-30): 4자리 PIN → 최대 12자 비밀번호 + 권한 분리(관리자/일반).
          완료 건 [회신 확인] — 수신자가 체크·입력·서명한 내용을 읽기 전용으로 표시,
          [PDF 다운로드]로 완료 서류 내려받기. 양식 '산모계약서' 추가(이폼사인 논산지사 계약서 7쪽,
          동의 4항목 + 서명 3곳). 카톡 배너를 열기 전 링크 없는 안내문을 자동 복사.
   · v43(2026-12-03): 일반 로그인에도 작성 권한 허용 — 일반 = 목록·미리보기·회신 확인 + 새 문서 작성.
          발송 표시·문자/카톡·안내문 복사·삭제·PDF 다운로드는 관리자 전용(서버도 같은 범위로 검사).
   · v53(2026-12-06): [계약서 카톡 복사] = 안내문 + 계약서 문구·링크를 한 번에 복사(예찬님 지시),
          따로 있던 [안내문 복사] 버튼 제거, 복사가 끝나면 자동 '발송' 처리(서버가 관리현황 H열도 반영).
   · v54(2026-12-07): 관리사 계약서 '계룡+논산'을 두 통이 아니라 **한 통(7쪽)**으로 발송 — 동의 1쪽·
          보안각서 2쪽(계룡·논산)·계룡 계약서 2쪽·논산 계약서 2쪽을 한 문서로 묶어 서명 5곳(sig1~sig5)을
          한 번에 받습니다. 이름/주민번호/연락처/서명칸 좌표를 완료 계약서와 대조해 보정(표 칸 안쪽 여백,
          (서 명)/(인) 뒤 빈칸에 서명, 인쇄 라벨과 같은 높이).
   · v46(2026-12-05): 워드형 양식 편집기(📝 양식 만들기 / 편집) + 커스텀 양식 문서 발송.
          A4 페이지 편집·서식 툴바·표·이미지, 자동입력·체크박스·글쓰기·서명란 필드,
          양식은 시트 '양식목록'에 저장하고 그 양식으로 서명 링크 발급 → 수신자 작성 → A4 PDF 보관.
          양식 만들기/편집은 관리자 화면에만 보이고, 저장·삭제 API도 서버에서 관리자만 허용.
   · v55(2026-12-08): 산모계약서 6쪽(계약금액 산출내역)을 이폼사인 `(서식4)`와 동일하게 채움 —
          이용자 이름 외 13칸(➀ 합계·정부지원·본인부담 × 합계/표준/부가, 부가서비스 내용,
          ➁ 표준서비스 총가격·본인부담금 × 기준/자율)을 총액·정부지원금·추가금에서 자동 계산,
          부가서비스가 없으면 '해당없음'. 관리자 작성화면에 추가(부가)서비스 금액·내용 칸 추가.
          4·7쪽 총액·본인부담은 표준서비스 금액, 6쪽 ➀합계만 표준+부가로 적다(이폼사인 완료본 대조).
   · v56(2026-12-08): 종료안내문 등 [카톡] 배너 보낼 때 안내문+링크가 실제로 복사되게 고침 —
          클릭 안에서 동기 execCommand('copy')로 먼저 복사 → 발송 표시 → 0.3초 뒤 카톡 배너.
          (예전에는 비동기 clipboard를 걸고 곧바로 카톡을 열어, 포커스를 잃는 순간 복사가 취소됐음)
          동기 복사가 막히면 안내문을 띄워 길게 눌러 복사하게 하고, [링크만 복사]도 같은 방식으로.
   · v57(2026-12-09, 예찬님 지시): 발송 전 공란 검증 — 필수 칸이 하나라도 비어 있으면
          [링크 만들기]가 서버에 만들기(발송) 요청을 보내지 않고 "공란이 있습니다: 항목명"을 띄웁니다.
          비어 있는 칸은 빨간 테두리로 표시하고 첫 칸으로 스크롤·포커스를 옮깁니다.
          수신자 화면도 체크·서명이 비어 있으면 같은 형식으로 항목 이름을 알려 줍니다(제출 차단).
   · v58(2026-12-09, 예찬님 지시): [카톡] 버튼이 복사하는 안내문을 실제 발송 문구 그대로 —
          "{이름}님, 안녕하세요. / 서비스 종료안내문을 보내 드립니다. / 이용기간: 시작 ~ 종료 / (빈 줄) /
           아래 링크에서 내용을 확인하시고 전자서명해 주시면 감사하겠습니다."
          (발신 태그·긴 주소·링크 주의 문구는 넣지 않습니다 — 링크는 배너 카드가 가집니다.)
          문서 종류별(종료안내문·산모계약서·관리사 계약서·커스텀 양식)로 문구를 맞춥니다.
          클립보드도 휴대폰에서 실제로 들어가게 고침 — iOS Safari가 readonly 칸의 select()를
          무시해 '복사됨'으로 거짓 성공하던 문제(선택이 잡혔는지 확인 + contentEditable/readOnly 해제),
          동기 복사가 막히면 비동기 클립보드로 한 번 더, 그래도 안 되면 안내문 창을 띄웁니다.
   · v60(2026-12-10, 예찬님 지시): 계약서 미리보기가 뒤쪽으로 그려지던 버그 수정 —
          [미리보기]를 두 번 누르면 시트가 두 겹으로 쌓이는데, 화면 코드가 같은 id
          (#pages·#docwrap·#load)를 문서 전체에서 찾다 보니 내용이 먼저 열린(뒤쪽) 시트에 그려지고
          맨 앞 시트는 비어 보였습니다. [닫기]도 첫 번째 시트를 지워 엉뚱한 시트가 남았습니다.
          → 미리보기는 한 번에 하나만 열고(여는 중이거나 열려 있으면 두 번째 요청 무시),
            그리는 화면 조회는 지금 컨테이너(#pvbody·#app) 안에서만, 닫을 때는 연 시트를 직접 지웁니다.
   · v61(2026-12-10, 예찬님 지시): [카톡]에서 안내문 복사가 안 되고 배너만 먼저 나가던 문제 —
          **복사 직후 0.32초 뒤 자동으로 Kakao.Share.sendDefault를 부르던 코드를 완전히 없앴습니다.**
          모바일·인앱 웹뷰에서는 그 사이 복사가 씹히거나 안내문을 붙여넣기 전에 배너만 먼저 전송됐습니다.
          → ① [카톡] 클릭 안에서 안내문 동기 복사(막히면 비동기 클립보드)
           ② 성공·실패와 관계없이 **항상** 안내문 확인 시트: 전문 표시(길게 눌러 복사 가능),
              복사 성공/실패 안내, [안내문 다시 복사]와 [카톡 배너 보내기] 버튼 분리
           ③ 배너는 사용자가 [카톡 배너 보내기]를 직접 눌렀을 때만 전송
   · v62(2026-12-11, 예찬님 슬랙 지시): 이폼사인 원본과 전수 대조해 빠졌던 두 칸을 이식하고,
          세종(봄다움) 산모계약서 4쪽 제공기관 소재지·연락처를 바로잡았습니다.
          ① 5쪽 제6조 `산모님의 1일 환급 금액은 (    ) 입니다` — 표준 본인부담금 ÷ 서비스 일수
             (원 미만 버림, 예: 893,000÷15=59,533원)를 자동 기입 (calc:refund).
             부가서비스가 있어도 4·5·7쪽과 같이 표준 본인부담 기준으로 계산합니다(작성규칙).
          ② 7쪽 본인부담 영수증 `거래번호` — 서비스시작일(YYYYMMDD)-순번, 같은 날 여러 건이면
             -1부터 차례대로 (예: 20261211-1). 작성 화면에서 자동으로 채우고 고칠 수 있습니다.
          ③ sanmo_sejong.pdf 4쪽 `소재지·연락처` — 논산 주소(042-980-2779)로 남아 있던 것을
             제공자 등록신청서·세종시 제공기관 목록의 봄다움 본사 주소
             `세종특별자치시 소담로 93, 4층 411호(아이콤스타시티타워)` / `044-865-0212`로 수정.
   · v67(2026-12-11, 탄야깐): '서명 제출'이 '제출에 실패했습니다'로 막히던 문제 대응 —
          서버는 서명 그림이 800자 미만이면 조용히 거절(sign_required)했는데, 화면은 '필수 7/7'로
          통과시켜 원인을 알 수 없었습니다. ① 서명이 너무 작으면 서명 칸에서 바로 알려 주고,
          ② 제출이 실패하면 서버가 알려 준 이유를 화면에 표시합니다(콘솔에도 남김).
   · v68(2026-12-11, 홍대리 지적): 이미 로그인된 세션(sessionStorage SID)으로 바로 목록에 들어올 때도
          작성 화면의 자료(people)를 미리 연결합니다(EsignPpl.warm). 새로고침·재입장에서
          '자료 연결이 필요합니다' 배너가 다시 뜨지 않습니다.
   · v70(2026-12-11, 예찬님 슬랙 지시 4건): 작성 화면에서 고른 서명일(작성일)을 문서가 그대로 씁니다.
          예전에는 날짜 칸이 늘 '오늘'로 고정이었습니다. 이제 작성 화면에서 날짜를 고르면
          prefill.wdate 에 담겨 수신자 화면·완료 PDF 에도 그 날짜가 찍힙니다.
          '이 칸만 다르게' 적은 이름은 prefill['ov_필드id'] 로 담겨 그 칸에서만 다르게 보입니다.
   · v71(2026-12-16, 예찬님 지시): 산모계약서에서 영수증 PDF(7쪽 본인부담 영수증) 제외 —
          SANMO_PAGES 1~6쪽, 영수증 서명(sig3)·거래번호 입력/자동생성 제거, 발송 문구 정리.
          기존 완료 문서 PDF는 그대로 두고, 새 문서·미리보기·최종 PDF부터 6쪽으로 만듭니다.
   · v72(2026-12-16, 예찬님 지시): 오전 일괄 발송 모드 — 대기 문서 대상 필터(문서 종류·연락처),
          이미 발송·완료된 같은 대상과 선택 내 중복 자동 제외, 발송 전 확인 목록(체크 해제 가능),
          한 건씩 카톡 안내문·배너/문자로 이어지는 큐, 발송 표시는 보낸 뒤에만.
   · v73(2026-12-16, 예찬님·탄야깐 기준): 당분간 수동 발송 — 완성 문서는 대기열(대기)에만 두고
          여기서도 한 건씩 직접 확인해 보내는 수동 큐로만 진행합니다. 자동/수동 전환은 계룡알림 앱
          최종결재함 자동결제 토글(기본 OFF=수동)이 기준이며, 발송 시점(산모계약서 시작 전날·
          금요일은 월요일 시작 건까지 / 종료안내문 당일 종료) 필터·표시를 넣었습니다.
   · v74(2026-12-16, 예찬님 지시 "그 내용이 아니였잖아.. 다시 살려"): v71에서 뺀 산모계약서
          영수증(7쪽 본인부담 영수증)을 다시 살립니다 — SANMO_PAGES 1~7쪽, 7쪽 필드·영수증 서명(sig3),
          거래번호 자동생성·입력칸, 발송 문구 원복. v72·v73 일괄 발송/수동 발송 기능은 그대로 둡니다.
   · v75(2026-12-16, 예찬님 지시 "어 빼고 완료나 전체에서 계약서를 종류별로 볼수있는 셀랙터와
          검색기능을 추가해줘"): 관리자 목록 위 [대기열 확인 · 수동 일괄 발송] 버튼과 일괄 발송 코드를
          걷어내고, 상태 탭 아래에 계약서 종류 셀렉터(실제 목록에 있는 종류만)와 이름·연락처 검색창을
          한 줄로 추가합니다. 탭을 옮겨도 종류·검색어가 유지되고, 결과가 없으면 안내 문구를 보여 줍니다.
   · v76(2026-12-17, 예찬 님 지시): 산모계약서를 지사별 서식으로 나눕니다 — 계룡(sanmo_gyeryong.pdf)·
          논산(sanmo.pdf)·세종(sanmo_sejong.pdf). 계룡 서식의 4쪽 제공기관은 `가온누리산후도우미(계룡 지사장 :이 나 연)` /
          `충남 계룡시 서금암3길 16-3 1층 101호` / `042 - 841 - 2777` 이고, 2·4·5·7쪽 본문·칸 자리가 논산 서식과 달라
          필드를 SANMO_FIELDS_GY 로 따로 둡니다(fields.js). `계약목록` C열 지사에는 `공통` 대신 계룡/논산/세종이
          들어가고, 작성 화면의 지사 셀렉터로 바꿀 수 있으며 `관리현황` I열(바우처)·D열(지역)으로 자동 선택됩니다.
          옛 문서(지사 `공통`)는 모두 논산 서식으로 서명받은 문서라 논산으로 봅니다(완료 PDF·서명 화면 그대로).
   · v80(2026-12-19, 예찬 님 지시 "봄다움껀 봄다움에 맞춰줘야지"): 세종(봄다움) 산모계약서를 봄다움 기준으로
          다시 만들고, 봄다움 문서의 카톡 배너·브라우저 제목도 봄다움이 나오게 합니다.
          ① sanmo_sejong.pdf 재작성 — 4쪽 `봄다움산후도우미(세종 지사장 :김 정 현 )` /
             `세종특별자치시 소담로 93, 4층 411호(아이콤스타시티타워)` / `044-865-0212`,
             7쪽 발행명 `봄다움산후도우미` + 봄다움 직인(이폼사인 `관리사계약서식(세종봄다움)` 에서 추출),
             1쪽 `※ 봄다움산후도우미를 이용해주셔서 감사합니다.`, 5쪽 봄다움 직인. 글자는 벡터(검색·복사 가능)로
             다시 넣어 선명하게 하고, 아래에 남아 있던 옛 가온누리 직인 이미지는 완전히 지웠습니다.
             3·5쪽 날짜 `20   년   월   일` 의 인쇄된 `20`(v79 중복 제거분)도 그대로 지웠습니다. `?v=4` 로 올림.
          ② 봄다움 문서(세종 산모계약서·관리사 계약서식)의 카톡 배너 이미지를 `og_bomdaum.png` 로 바꾸고
             브라우저 탭 제목도 `봄다움산후도우미 전자계약` 으로 표시합니다.
   · v82(2026-12-21, 예찬님 지시): 회신 확인 화면 상단 [인쇄] 옆에 [PDF 저장] 버튼 추가 —
          드라이브에 보관된 최종 PDF(서명·직인 포함)를 바로 파일로 저장합니다.
          상세 화면 [PDF 다운로드]와 같은 saveFinalPdf() 로직을 함께 씁니다.
   · v85(2026-12-28, 예찬님 지시): 전자계약 목록 카드·상세 헤더에 산모 번호(관리현황 B열 No., 예: No.292) 표시 —
          ESIGN_API v37 list·detail 의 no 를 쓰고, 목록 검색어에도 번호를 포함합니다.
   · v87(2026-12-31, 예찬님 지시): 오늘현황 viewer_hold(보기+지급보류)도 general 권한으로 자동 진입 —
          부모 role viewer_hold 를 general 로 매핑하고(서버 ESIGN_API v26 이 general 로 판정, admin 승격 없음),
          내장 자동 로그인에서 급여명세 people 비밀번호 로그인은 관리자일 때만 시도합니다(일반·viewer_hold 는 esign 토큰 warm).
   ============================================================= */
var API = 'https://script.google.com/macros/s/AKfycbxNkgjaS8ERq4ZYywNroxxsROdofkLe6HEzxQDRnFSraBJGu0yKoXAEE5zc0ZpcI5G8/exec';
var CONTRACT_PDF = 'contract.pdf';
var CLOSE_PDF = 'close.pdf';
var SANMO_PDF = 'sanmo.pdf?v=2';
var SEJONG_PDF = 'sejong.pdf';                    // v47: 관리사님 계약서식(세종봄다움) 4쪽
var SANMO_SEJONG_PDF = 'sanmo_sejong.pdf?v=4';    // v47: 산모계약서 세종(봄다움) — v80: 봄다움 기준 재작성(v79 연도 20 제거 포함, ?v=4)
var SANMO_GYERYONG_PDF = 'sanmo_gyeryong.pdf?v=1'; // v76: 산모계약서 계룡 — 제공기관(주소·연락처)이 다른 계룡 서식
/* v78: PDF 이름 뒤 ?v= 는 브라우저·휴대폰이 예전 PDF(연도 `20` 중복본 등)를 캐시에서 다시 쓰지 않게 하는 표시입니다.
   PDF 안의 내용을 고칠 때마다 이 번호를 올려 주세요(GitHub Pages는 query를 무시하고 같은 파일을 줍니다). */
/* 문서 종류: 관리사님 계약서식(contract) / 서비스 종료안내문(close) / 산모계약서(sanmo) / 관리사 계약서식 세종(sejong) */
var FORM = 'contract';
var FORM_SEEN = 'contract';
function isClose() { return FORM === 'close'; }
function isSanmo() { return FORM === 'sanmo'; }
function isSejong() { return FORM === 'sejong'; }
function isCustom() { return FORM === 'custom'; }   // v46: 워드형(커스텀) 양식 문서
/* v47: 세종(봄다움) 문서인지 — 세종 관리사 계약서식이거나, 산모계약서에서 업체를 세종으로 고른 경우 */
function isSejongDoc(c) {
  c = c || CT || {};
  var pf = c.prefill || {};
  return formOfType(c.type || '') === 'sejong' || String(c.branch || '') === '세종' || pf.jisa === '세종';
}
function brandOf(c) { return isSejongDoc(c) ? '봄다움산후도우미' : '가온누리산후도우미'; }
/* v76: 산모계약서 지사 — `계룡` / `논산` / `세종`
   · 새 문서는 branch·prefill.jisa 에 지사가 그대로 저장됩니다
   · 2026-12-17 이전 문서는 branch 가 `공통` 이고 모두 논산 서식(sanmo.pdf)으로 서명됐으므로 논산으로 봅니다 */
function sanmoJisa(c) {
  c = c || CT || {};
  var pf = c.prefill || {};
  var s = String(pf.jisa || '') + ' ' + String(c.branch || '');
  if (/세종/.test(s)) return '세종';
  if (/계룡/.test(s) && !/논산/.test(s)) return '계룡';
  return '논산';
}
function sanmoPdfOf(branch) {
  var b = String(branch || '');
  if (b === '세종') return SANMO_SEJONG_PDF;
  if (b === '계룡') return SANMO_GYERYONG_PDF;
  return SANMO_PDF;          // 논산(옛 `공통` 포함)
}
function docPdf() {
  if (isClose()) return CLOSE_PDF;
  /* v76: 작성 화면은 아직 CT가 없으므로, create.js 가 고른 지사의 서식을 SANMO_BRANCH_PDF 로 넘겨 줍니다 */
  if (isSanmo()) return window.SANMO_BRANCH_PDF || sanmoPdfOf(sanmoJisa());
  if (isSejong()) return SEJONG_PDF;
  return CONTRACT_PDF;
}
function formOfType(t) {
  var s = String(t == null ? '' : t);
  if (/종료/.test(s)) return 'close';
  if (/산모/.test(s)) return 'sanmo';
  if (/세종/.test(s)) return 'sejong';
  return 'contract';
}
/* 문서 1건의 양식 종류 — 저장된 자료의 type 이 정리되어도 prefill.jisa 로 세종을 구분합니다 */
function formOfDoc(c) {
  var f = formOfType((c && c.type) || '');
  if (f === 'contract' && ((c && c.prefill) || {}).jisa === '세종') return 'sejong';
  return f;
}
function isSanmoType(c) { return !(c && c.templateId) && formOfType((c && c.type) || '') === 'sanmo'; }
var PW = 595, PH = 841;          // A4 (pt)
var OV = 4;                      // 입력 글자 오버레이 해상도(1pt=4px ≈ 288dpi)
var FONT = '"Noto Sans KR","Malgun Gothic","Apple SD Gothic Neo","NanumGothic",sans-serif';
var SIDKEY = 'esign_sid_v3';
/* v29: 관리자 자동로그인 — 오늘현황 앱과 같은 방식으로 PIN을 이 기기에만 저장합니다.
   (localStorage / 가역 인코딩. [나가기]를 누르면 즉시 지웁니다.) */
var TOKKEY = 'esign_tok_v1';   // v42: 비밀번호 대신 30일 토큰을 저장합니다
var ROLEKEY = 'esign_role_v1';
/* v38/v44: 최대 12자 비밀번호 + 권한 분리(관리자/일반).
   · 관리자 비밀번호: 삭제까지 모든 기능(작성·발송·수정·삭제·미리보기·회신 미리보기·PDF 다운로드)
   · 일반 비밀번호: 삭제만 빼고 모든 기능 — 작성·발송 표시·문자/카톡·안내문 복사·PDF 보기·다운로드
     (서버도 같은 범위: general 은 del 만 forbidden, create·setstatus·pdf 등 나머지 전부 허용)
   비밀번호는 화면 코드에 넣지 않고 서버(Apps Script)가 검증해 권한(role)을 돌려줍니다. */
var ROLE = '';                       // '' | 'admin' | 'general'
function isAdmin() { return ROLE === 'admin'; }

/* ---------------- 공통 ---------------- */
function $(s, r) { return (r || document).querySelector(s); }
function el(html) {
  var t = document.createElement('template');
  t.innerHTML = String(html).trim();
  if (t.content.children.length === 1) return t.content.firstElementChild;
  var d = document.createElement('div');
  d.appendChild(t.content);
  return d;
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function qs(name) {
  var m = new RegExp('[?&]' + name + '=([^&]*)').exec(location.search);
  return m ? decodeURIComponent(m[1]) : '';
}
function pad2(n) { return (n < 10 ? '0' : '') + n; }

/* =============================================================
   입력 자동 하이픈 (전화번호·날짜·주민등록번호)
   · 숫자만 입력·붙여넣기 해도 실시간으로 하이픈이 들어간다
   · 하이픈 뒤에서 백스페이스를 누르면 앞 숫자까지 함께 지운다
   ============================================================= */
var MASK_D = /[0-9]/;
function onlyDigits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }

/* 전화번호: 01012345678 → 010-1234-5678 / 0421234567 → 042-123-4567
   0212345678 → 02-1234-5678 / 021234567 → 02-123-4567 (숫자 최대 11자리) */
function fmtPhone(v) {
  var d = onlyDigits(v).slice(0, 11);
  if (!d) return '';
  if (d.slice(0, 2) === '02') {                                   // 서울 02
    if (d.length <= 2) return d;
    if (d.length <= 5) return d.slice(0, 2) + '-' + d.slice(2);
    if (d.length <= 9) return d.slice(0, 2) + '-' + d.slice(2, 5) + '-' + d.slice(5);
    return d.slice(0, 2) + '-' + d.slice(2, 6) + '-' + d.slice(6);
  }
  if (/^050[5-8]/.test(d)) {                                      // 0505·0506·0507·0508 (4자리 국번)
    if (d.length <= 4) return d;
    if (d.length <= 7) return d.slice(0, 4) + '-' + d.slice(4);
    return d.slice(0, 4) + '-' + d.slice(4, 7) + '-' + d.slice(7);
  }
  if (d.length <= 3) return d;
  if (/^01[0-9]/.test(d) || /^07[0-9]/.test(d) || /^06[0-9]/.test(d)) {   // 휴대폰·인터넷전화 3-4-4
    if (d.length <= 7) return d.slice(0, 3) + '-' + d.slice(3);
    return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
  }
  if (d.length <= 6) return d.slice(0, 3) + '-' + d.slice(3);     // 지역번호 3-3-4 (042-123-4567)
  if (d.length <= 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
  return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
}

/* 날짜: 20200202 → 2020-02-02 (숫자 최대 8자리) */
function fmtDate(v) {
  var d = onlyDigits(v).slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return d.slice(0, 4) + '-' + d.slice(4);
  return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6);
}

/* 주민등록번호: 8503301080016 → 850330-1080016 (숫자 최대 13자리) */
function fmtJumin(v) {
  var d = onlyDigits(v).slice(0, 13);
  if (d.length <= 6) return d;
  return d.slice(0, 6) + '-' + d.slice(6);
}

function maskCaret(str, digitCount) {          // digitCount번째 숫자 바로 뒤 위치
  if (digitCount <= 0) return 0;
  var n = 0;
  for (var i = 0; i < str.length; i++) {
    if (MASK_D.test(str.charAt(i))) {
      n++;
      if (n >= digitCount) return i + 1;
    }
  }
  return str.length;
}

/* 입력칸에 자동 포맷 연결 */
function attachAutoFormat(input, fmt) {
  if (!input) return;
  var last = input.value || '';
  input.addEventListener('input', function (e) {
    var raw = input.value || '';
    var it = (e && e.inputType) || '';
    var sel = input.selectionStart;
    var cut = -1;
    if (it.indexOf('delete') === 0 && last.length === raw.length + 1) {
      for (var i = 0; i < last.length; i++) {
        if (last.charAt(i) !== (raw.charAt(i) || '')) { cut = i; break; }
      }
    }
    if (cut > 0 && last.charAt(cut) === '-') {   // 하이픈만 지워진 경우 → 앞 숫자까지 함께 지움
      raw = last.slice(0, cut - 1) + last.slice(cut + 1);
      sel = cut - 1;
    }
    var out = fmt(raw);
    input.value = out;
    if (sel != null) {
      var before = 0;
      for (var j = 0; j < sel && j < raw.length; j++) if (MASK_D.test(raw.charAt(j))) before++;
      var pos = maskCaret(out, before);
      try { input.setSelectionRange(pos, pos); } catch (err) { }
    }
    last = out;
  });
  input.addEventListener('blur', function () {   // 붙여넣기·자동완성 뒤 한 번 더 정리
    var out = fmt(input.value);
    if (out !== input.value) input.value = out;
    last = out;
  });
}
function todayParts() {
  var d = new Date();
  return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
}
function api(payload) {
  return fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'follow'
  }).then(function (r) {
    return r.text().then(function (t) {
      try { return JSON.parse(t); }
      catch (e) {
        var msg = String(t || '').replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
        throw new Error('HTTP ' + r.status + (msg ? ' · ' + msg : '응답을 읽지 못했습니다'));
      }
    });
  });
}
/* ---------------- v83: 수신자 계약서 불러오기(get) 전용 — 15초 타임아웃 + 자동 재시도(최대 2회) ----------------
   · 12-24 문서현 산모 링크 첫 접속: Apps Script POST가 38초 멈췄다가 status 0으로 실패(직후 재접속은 2초에 정상).
   · get은 읽기만 하므로 다시 보내도 안전하다. submit(서명 제출)·create 같은 쓰기는 중복 위험이 있어 api() 그대로 재시도하지 않는다.
   · 15초 타임아웃 → 실패/타임아웃 시 1.5초·3초 간격으로 최대 2회 재시도(총 3회).
   · not_found 같은 확정 오류는 재시도하지 않고 바로 돌려준다. */
var GET_TIMEOUT_MS = 15000;
var GET_RETRY_WAITS = [1500, 3000];
var GET_DEFINITE_ERRORS = { not_found: 1, unauthorized: 1, forbidden: 1, bad_token: 1, expired: 1 };
function apiWithTimeout(payload, timeoutMs) {
  var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  var timer = null;
  var opts = {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'follow'
  };
  if (ctl) {
    opts.signal = ctl.signal;
    timer = setTimeout(function () { try { ctl.abort(); } catch (e) { } }, timeoutMs);
  }
  function done() { if (timer) { clearTimeout(timer); timer = null; } }
  return fetch(API, opts).then(function (r) {
    return r.text().then(function (t) {
      try { return JSON.parse(t); }
      catch (e) {
        var msg = String(t || '').replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
        var perr = new Error('HTTP ' + r.status + (msg ? ' · ' + msg : '응답을 읽지 못했습니다'));
        perr.httpStatus = r.status;
        throw perr;
      }
    });
  }).then(function (v) { done(); return v; }, function (e) {
    done();
    if (e && e.name === 'AbortError') { var te = new Error('timeout'); te.timeout = true; throw te; }
    throw e;
  });
}
function apiGetWithRetry(payload, onRetry) {
  var maxRetry = GET_RETRY_WAITS.length;
  var attempt = 0;
  function run() {
    attempt++;
    return apiWithTimeout(payload, GET_TIMEOUT_MS).then(function (r) {
      if (r && r.ok === false) {
        if (GET_DEFINITE_ERRORS[r.error] || attempt > maxRetry) return r;   // 확정 오류·마지막 시도는 그대로 안내
        throw new Error(r.error || 'server_error');
      }
      return r;
    }).catch(function (err) {
      if (attempt > maxRetry) throw err;
      if (typeof onRetry === 'function') onRetry(attempt, maxRetry);
      return new Promise(function (resolve) { setTimeout(resolve, GET_RETRY_WAITS[attempt - 1]); }).then(run);
    });
  }
  return run();
}
function toast(msg) {
  var t = el('<div style="position:fixed;left:50%;bottom:calc(var(--bar) + 22px);transform:translateX(-50%);' +
    'background:rgba(23,24,26,.9);color:#fff;font-size:13.5px;padding:9px 14px;border-radius:20px;z-index:90;' +
    'max-width:84vw;text-align:center">' + esc(msg) + '</div>');
  document.body.appendChild(t);
  setTimeout(function () { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; }, 1600);
  setTimeout(function () { t.remove(); }, 2000);
}
/* ---------------- v57: 발송 전 공란 검증 ----------------
   · 작성(발송인) 화면: [링크 만들기] = 링크를 만들어 보내는 첫 동작이라, 누를 때 필수 칸을 모두 확인합니다.
     비어 있으면 서버에 만들기 요청을 보내지 않고 "공란이 있습니다: 항목명"을 띄웁니다.
   · 수신자 화면: 체크·서명이 비어 있으면 제출하지 않고 같은 형식으로 알려 줍니다.
   · 디자인 가이드 6.5(오류 = 테두리 bad + 무엇이 문제인지 한 줄) · 13.3(누르면 어디가 빠졌는지 알려 줌) */
function blankNotice(labels) { return '공란이 있습니다: ' + labels.join(', '); }

/* 작성 화면 양식별 필수 칸 — 화면에 보이는 순서대로 [입력칸 id, 항목 이름] */
var CREATE_REQ = {
  contract: [
    ['c_name', '관리사 성명'], ['c_jumin', '주민등록번호'], ['c_phone', '연락처'],
    ['c_start', '계약기간 시작'], ['c_end', '계약기간 종료'], ['c_addr', '관리사 주소']
  ],
  close: [
    ['x_name', '이용자(산모) 성명'], ['x_phone', '연락처'], ['x_worker', '제공인력(관리사)'],
    ['x_start', '서비스 시작일'], ['x_end', '서비스 종료일'], ['x_voucher', '이용유형(바우처)'],
    ['x_term', '서비스기간(일수)'], ['x_beforePeriod', '기존 제공기간'], ['x_afterPeriod', '변경 제공기간'],
    ['x_beforeWorker', '기존 제공인력'], ['x_afterWorker', '변경 제공인력'], ['x_apply', '변경 적용일']
  ],
  sanmo: [
    ['s_name', '이용자(산모) 성명'], ['s_birth', '생년월일'], ['s_phone', '연락처'], ['s_addr', '주소'],
    ['s_start', '계약기간 시작'], ['s_end', '계약기간 종료'], ['s_days', '일수(일간)'],
    ['s_total', '총 금액'], ['s_gov', '정부지원금'], ['s_self', '본인부담금'],
    ['s_worker', '제공인력(1) 성명'], ['s_workerPhone', '제공인력(1) 연락처']
  ],
  custom: [
    ['q_name', '받는 분 성명'], ['q_phone', '연락처'], ['q_start', '시작일'], ['q_end', '종료일']
  ]
};
function createFormKind(type) {
  var s = String(type || '');
  if (s.indexOf('tpl:') === 0) return 'custom';
  if (s === '서비스 종료안내문') return 'close';
  if (s === '산모계약서') return 'sanmo';
  return 'contract';
}
function createBlanks(kind, root) {
  var out = [];
  (CREATE_REQ[kind] || []).forEach(function (r) {
    var n = root.querySelector('#' + r[0]);
    if (!n) return;                          // 다른 양식의 칸은 화면에 없으므로 건너뜀
    if (!String(n.value == null ? '' : n.value).trim()) out.push({ el: n, label: r[1] });
  });
  if (kind === 'custom') {                   // 커스텀 양식의 자동입력 항목도 값이 들어가야 합니다
    root.querySelectorAll('.q_var').forEach(function (n) {
      if (!String(n.value == null ? '' : n.value).trim()) {
        out.push({ el: n, label: String(n.getAttribute('data-var') || '자동입력 항목') });
      }
    });
  }
  return out;
}
/* 한 칸 표시: 빨간 테두리 + 칸 아래 한 줄 (칸마다 같은 문구를 반복하지 않습니다) */
function markBlankField(n) {
  if (!n) return;
  n.classList.add('blank');
  try { n.setAttribute('aria-invalid', 'true'); } catch (e) {}
  var row = n.closest ? n.closest('.formrow') : null;
  if (!row || row.querySelector('.blankmsg')) return;
  var m = document.createElement('div');
  m.className = 'blankmsg';
  m.textContent = '필수 입력 — 비워 두면 발송할 수 없습니다';
  if (n.parentNode && n.parentNode.classList && n.parentNode.classList.contains('formrow')) n.insertAdjacentElement('afterend', m);
  else row.appendChild(m);          // '변동없음' 같은 체크가 붙은 칸도 바로 아래에 붙입니다
}
function unmarkBlankField(n) {
  if (!n) return;
  n.classList.remove('blank');
  try { n.removeAttribute('aria-invalid'); } catch (e) {}
  var row = n.closest ? n.closest('.formrow') : null;
  if (row) { var m = row.querySelector('.blankmsg'); if (m) m.remove(); }
}
function clearBlankMarks(root) {
  var r = root || document;
  Array.prototype.slice.call(r.querySelectorAll('.blank')).forEach(function (n) { n.classList.remove('blank'); });
  Array.prototype.slice.call(r.querySelectorAll('.blankmsg')).forEach(function (n) { n.remove(); });
}
function showBlankAlert(box, labels) {
  if (!box) return;
  box.innerHTML = '<b>' + esc(blankNotice(labels)) + '</b>' +
    '<span class="sub">빨간 칸을 채운 뒤 다시 눌러 주세요. 공란이 있는 동안에는 발송되지 않습니다.</span>';
  box.classList.remove('hidden');
}
function hideBlankAlert(box) { if (box) { box.classList.add('hidden'); box.innerHTML = ''; } }
function focusBlankNode(n) {
  if (!n) return;
  try { n.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { try { n.scrollIntoView(); } catch (e2) {} }
  setTimeout(function () { try { n.focus({ preventScroll: true }); } catch (e) {} }, 320);
}

function dataUrlToBytes(u) {
  var b64 = u.split(',')[1], bin = atob(b64), n = bin.length, arr = new Uint8Array(n);
  for (var i = 0; i < n; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

/* ---------------- PDF(원본) ---------------- */
var _pdfDoc = null, _pageImg = {};
var _bytes = null, _bytesJob = null;   // 원본 PDF 바이트(화면·저장 공용, 1회만 내려받음)
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}
function contractBytes() {
  if (_bytes) return Promise.resolve(_bytes);
  if (_bytesJob) return _bytesJob;
  _bytesJob = fetch(docPdf()).then(function (r) {
    if (!r.ok) throw new Error('doc_fetch');
    return r.arrayBuffer();
  }).then(function (b) { _bytes = new Uint8Array(b); return _bytes; })
    .catch(function (e) { _bytesJob = null; throw e; });
  return _bytesJob;
}
function getPdf() {
  if (_pdfDoc) return Promise.resolve(_pdfDoc);
  return contractBytes().then(function (bytes) {
    return pdfjsLib.getDocument({
      data: bytes.slice(0),
      cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/', cMapPacked: true
    }).promise;
  }).then(function (d) { _pdfDoc = d; return d; });
}
function renderPageCanvas(pno, pxWidth) {
  return getPdf().then(function (pdf) {
    return pdf.getPage(pno);
  }).then(function (page) {
    var scale = pxWidth / PW;
    var vp = page.getViewport({ scale: scale });
    var cv = document.createElement('canvas');
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () { return cv; });
  });
}
function pageImage(pno) {   // 화면용 이미지 캐시(~170dpi)
  if (_pageImg[pno]) return Promise.resolve(_pageImg[pno]);
  return renderPageCanvas(pno, 1400).then(function (cv) {
    _pageImg[pno] = cv.toDataURL('image/jpeg', 0.9);
    return _pageImg[pno];
  });
}

/* ---------------- 필드/값 ---------------- */
var S = { checks: {}, signs: {}, opts: {}, texts: {}, filledFirst: false };
var PAGES = [];
var fieldEls = {}, pageEls = {}, pageW = 360;

/* v54(2026-12-07): 계룡+논산 = 두 통이 아니라 한 통(7쪽 전체)으로 발송 */
function isBothBranch(branch) {
  var b = String(branch || '');
  return b.indexOf('계룡') >= 0 && b.indexOf('논산') >= 0;
}
function branchPages(branch) {
  if (String(branch || '') === '논산') return [1, 3, 6, 7];
  if (isBothBranch(branch)) return [1, 2, 3, 4, 5, 6, 7];   // 동의·보안각서 2장·계룡 2장·논산 2장
  return [1, 2, 4, 5];
}
/* v47: 문서 종류별 필드·페이지 (세종 관리사 계약서식은 4쪽 한 벌) */
function formFieldsOf(form, branch) {
  if (form === 'close') return CLOSE_FIELDS;
  if (form === 'sanmo') return sanmoFieldsFor(branch);      // v76: 계룡 서식은 칸 자리가 따로(SANMO_FIELDS_GY)
  if (form === 'sejong') return SEJONG_FIELDS;
  return CONTRACT_FIELDS;
}
function formPagesOf(form, branch) {
  if (form === 'close') return CLOSE_PAGES.slice(0);
  if (form === 'sanmo') return SANMO_PAGES.slice(0);
  if (form === 'sejong') return SEJONG_PAGES.slice(0);
  return branchPages(branch);
}
function reqFields() {
  return FIELDS.filter(function (f) { return f.req && PAGES.indexOf(f.p) >= 0; });
}
function isDone(f) {
  if (f.t === 'check') return !!S.checks[f.id];
  if (f.t === 'radio') return S.opts[f.id] != null;
  if (f.t === 'sign') return !!S.signs[f.id];
  if (f.t === 'text' || f.t === 'area') return String(S.texts[f.id] || '').trim().length > 0;
  return false;
}
function doneCount() {
  var n = 0; reqFields().forEach(function (f) { if (isDone(f)) n++; }); return n;
}

/* v57: 수신자 화면 필수 칸 이름 — 공란 안내에 항목 이름으로 보여 줍니다 */
var FIELD_NAMES = {
  contract: {
    chk1: '개인정보 수집·이용 동의 체크', chk2: '개인정보 제3자 제공 동의 체크',
    sig1: '동의서 서명', sig2: '보안각서 서명(계룡)', sig3: '보안각서 서명(논산)',
    sig4: '계룡 계약서 서명', sig5: '논산 계약서 서명'
  },
  sejong: {
    chk1: '개인정보 수집·이용 동의 체크', chk2: '개인정보 제3자 제공 동의 체크',
    sig1: '동의서 서명', sig2: '위탁계약서 서명', sig3: '보안각서 서명'
  },
  sanmo: {
    sc1: '개인정보 처리 동의 체크', sc2: '고유식별정보 처리 동의 체크',
    sc3: '민감정보 처리 동의 체크', sc4: '제3자 제공 동의 체크',
    sig1: '신청인 서명', sig2: '이용계약 서명', sig3: '영수증 서명'
  },
  close: {
    sig1: '산모 확인 서명',
    chk2: '기관을 알게 된 경로', chk1: '기관 선택 기준', chk10: '충분한 설명 여부', chk5: '상담 직원 친절도',
    chk11: '표준서비스 제공 적절성', chk7: '건강관리사 전문성', chk3: '건강관리사 친절도', chk6: '약속 날짜·시간 준수',
    chk9: '위생관리', chk8: '불편사항 해결 노력', chk4: '서비스 도움 여부', chk12: '추천 의향', chk13: '전반적 만족도'
  }
};
function fieldName(f) {
  if (!f) return '';
  if (f.label) return f.label;                       // 커스텀 양식은 편집기에서 붙인 이름
  var m = FIELD_NAMES[FORM] || {};
  if (m[f.id]) return m[f.id];
  return (f.t === 'sign' ? '서명' : f.t === 'check' ? '체크' : f.t === 'radio' ? '선택 항목' : '입력 항목') + ' (' + f.p + '쪽)';
}

/* v57: 수신자 화면 공란 안내 — 체크·서명이 비면 빨간 테두리 + 하단 안내 상자 */
var BLANK_SHOWN = false;
function setBlankNote(labels) {
  var note = document.getElementById('blankNote');
  if (!note) {
    note = el('<div class="blanknote" id="blankNote" role="alert"></div>');
    document.body.appendChild(note);
  }
  note.innerHTML = '<b>' + esc(blankNotice(labels)) + '</b>' +
    '<span class="sub">빨간 칸을 채우면 제출할 수 있습니다.</span>' +
    '<span class="x" role="button" tabindex="0" aria-label="닫기">✕</span>';
  var x = note.querySelector('.x');
  if (x) {
    x.addEventListener('click', hideBlankNote);
    x.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hideBlankNote(); } });
  }
}
function hideBlankNote() {
  BLANK_SHOWN = false;
  var note = document.getElementById('blankNote');
  if (note) note.remove();
  Array.prototype.slice.call(document.querySelectorAll('.f.blank')).forEach(function (n) { n.classList.remove('blank'); });
}
function refreshBlankMarks() {
  if (!BLANK_SHOWN) return;
  var left = [];
  reqFields().forEach(function (f) {
    var n = fieldEls[f.id];
    if (!n) return;
    var done = isDone(f);
    n.classList.toggle('blank', !done);
    if (!done) left.push(fieldName(f));
  });
  if (!left.length) hideBlankNote(); else setBlankNote(left);
}
function showRecipientBlanks(miss) {
  BLANK_SHOWN = true;
  setBlankNote(miss.map(fieldName));
  refreshBlankMarks();
  var f = miss[0], n = fieldEls[f.id];
  if (n) {
    try { n.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { try { n.scrollIntoView(); } catch (e2) {} }
    n.classList.add('flash');
    setTimeout(function () { n.classList.remove('flash'); }, 2400);
  }
}
/* v55(2026-12-08): 산모계약서 6쪽(계약금액 산출내역) 자동 계산 — 이폼사인 `(서식4)`와 같은 값
   · total·self 는 4·7쪽에 적는 **표준서비스** 금액, add 는 추가(부가)서비스 금액
   · 6쪽 ➀ 합계와 본인부담은 '표준 + 부가', 정부지원은 표준에만 붙는다 (이폼사인 완료본 대조)
   · 본인부담(self)이 비어 있으면 총액 - 정부지원으로 채우고, 부가서비스가 없으면 '해당없음' */
function pfNum(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
function moneyFmt(n) {
  if (n == null || n === '' || isNaN(n)) return '';
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
function sanmoCalc(pf) {
  pf = pf || {};
  var t0 = pfNum(pf.total), g0 = pfNum(pf.gov), s0 = pfNum(pf.self), a0 = pfNum(pf.add);
  var m = {
    t: t0 === '' ? null : Number(t0),
    g: g0 === '' ? null : Number(g0),
    s: s0 === '' ? null : Number(s0),
    a: a0 === '' ? 0 : Number(a0)
  };
  if (m.s == null && m.t != null && m.g != null) m.s = m.t - m.g;
  if (m.g == null && m.t != null && m.s != null) m.g = m.t - m.s;
  return m;
}
function calcVal(key, pf) {
  var m = sanmoCalc(pf), has = m.t != null, hasS = m.s != null;
  var noAdd = m.a ? moneyFmt(m.a) : '해당없음';
  switch (key) {
    case 'tot_sum': return has ? moneyFmt(m.t + m.a) : '';        // ➀ 합계 - 합계 (표준+부가)
    case 'tot_std': return has ? moneyFmt(m.t) : '';              // ➀ 합계 - 표준서비스
    case 'tot_add': return has ? noAdd : '';                      // ➀ 합계 - 부가서비스
    case 'gov_sum': return moneyFmt(m.g);                        // ➀ 정부지원 - 합계
    case 'gov_std': return moneyFmt(m.g);                        // ➀ 정부지원 - 표준서비스
    case 'self_sum': return hasS ? moneyFmt(m.s + m.a) : '';      // ➀ 본인부담 - 합계 (표준+부가)
    case 'self_std': return hasS ? moneyFmt(m.s) : '';            // ➀ 본인부담 - 표준서비스
    case 'self_add': return hasS ? noAdd : '';                    // ➀ 본인부담 - 부가서비스
    case 'addmemo': return String((pf || {}).addMemo || '').trim() || (has ? '해당없음' : '');
    case 'price_std': return has ? moneyFmt(m.t) : '';            // ➁ 총 가격 - 기준
    case 'price_auto': return has ? '해당없음' : '';              // ➁ 총 가격 - 자율
    case 'selfp_std': return hasS ? moneyFmt(m.s) : '';           // ➁ 본인부담금 - 기준
    case 'selfp_auto': return hasS ? '해당없음' : '';             // ➁ 본인부담금 - 자율
    case 'refund': {                                              // 5쪽 제6조 — 1일 환급 금액
      var d0 = parseInt(pfNum((pf || {}).days), 10);
      if (!hasS || !(d0 > 0)) return '';
      return moneyFmt(Math.floor(m.s / d0)) + '원';               // 원 미만 버림 (작성규칙: 893,000÷15=59,533원)
    }
  }
  return '';
}
/* v62: 영수증(7쪽) 거래번호 — 서비스시작일(YYYYMMDD)-순번, 같은 날 여러 건이면 -1부터 차례대로
   (계약서_작성규칙: 20261130-1 ~ 20261130-4). 목록(계약목록)의 같은 시작일 산모계약서 수로 셉니다. */
var TXN_SEQ = null;
function txnSeqBase() {
  if (TXN_SEQ) return TXN_SEQ;
  var m = {};
  (_lastList || []).forEach(function (c) {
    var s = String((c && c.start) || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return;
    if (!isSanmoType(c)) return;
    m[s] = (m[s] || 0) + 1;
  });
  TXN_SEQ = m;
  return m;
}
function txnAuto(start) {
  var s = String(start || '').replace(/[^0-9]/g, '');
  if (s.length !== 8) return '';
  s = s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8);
  var m = txnSeqBase();
  return s.replace(/-/g, '') + '-' + ((m[s] || 0) + 1);
}
function valOf(f, c) {
  var t = todayParts();
  var pf = (c && c.prefill) || {};
  /* v70(2026-12-11): 작성 화면에서 '이 칸만 다르게' 적은 값은 칸 id 로 저장해 그 칸에서만 씁니다 */
  if (f && f.id) {
    var ov = pf['ov_' + f.id];
    if (ov == null || ov === '') ov = pf['of:' + f.id];
    if (ov != null && ov !== '') return String(ov);
  }
  /* v70: 서명일(작성일) — 작성 화면에서 고른 날짜가 있으면 오늘 대신 그 날짜를 씁니다 */
  var wd = String(pf.wdate || (c && c.wdate) || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(wd)) wd = '';
  if (f.src && f.src.indexOf('p:') === 0) {
    var k0 = f.src.slice(2);
    return pf[k0] == null ? '' : String(pf[k0]);
  }
  if (f.src && f.src.indexOf('calc:') === 0) return calcVal(f.src.slice(5), pf);
  switch (f.src) {
    case 'name': return c.name || '';
    case 'birth': return c.birth || '';
    case 'jumin': return c.jumin || '';
    case 'address': return c.address || '';
    case 'phone': return c.phone || '';
    case 'yyyy': return wd ? wd.slice(0, 4) : String(t.y);
    case 'yy': return wd ? wd.slice(2, 4) : String(t.y).slice(2);
    case 'mm': return wd ? wd.slice(5, 7) : pad2(t.m);
    case 'dd': return wd ? wd.slice(8, 10) : pad2(t.d);
    case 'startY': return c.start ? c.start.slice(0, 4) : '';
    case 'startM': return c.start ? c.start.slice(5, 7) : '';
    case 'startD': return c.start ? c.start.slice(8, 10) : '';
    case 'endY': return c.end ? c.end.slice(0, 4) : '';
    case 'endM': return c.end ? c.end.slice(5, 7) : '';
    case 'endD': return c.end ? c.end.slice(8, 10) : '';
  }
  return '';
}
var _mc = document.createElement('canvas').getContext('2d');
function fitFont(text, wPt, hPt) {
  var size = Math.min(hPt * 0.64, 11.5);
  _mc.font = '500 100px ' + FONT;
  var w100 = _mc.measureText(text || '').width;
  if (!w100) return size;
  var fit = (wPt * 0.98) / (w100 / 100);
  return Math.max(4.2, Math.min(size, fit));
}

/* ---------------- 수신자 화면 ---------------- */
var app = null, CT = null, CO = null;
var DUO = null, SIG_ONE = '', STEP = 1, STEPN = 1, _stepA = null;
function fieldsOfDoc(ct) {
  if (ct && ct.template) return CustomDoc.fields(ct.template);
  var form = formOfDoc(ct);
  var jb = form === 'sanmo' ? sanmoJisa(ct) : ct.branch;
  var fl = formFieldsOf(form, jb);
  var pages = formPagesOf(form, ct.branch);
  return fl.filter(function (f) { return pages.indexOf(f.p) >= 0; });
}
function pickState(ct, st) {          // 문서 1건 몫만 골라내기
  var ids = {};
  fieldsOfDoc(ct).forEach(function (f) { ids[f.id] = 1; });
  var out = { checks: {}, signs: {}, opts: {}, texts: {} };
  ['checks', 'signs', 'opts', 'texts'].forEach(function (k) {
    Object.keys((st && st[k]) || {}).forEach(function (id) { if (ids[id]) out[k][id] = st[k][id]; });
  });
  return out;
}
function resetDocCache() {           // 문서 종류가 바뀌면 원본 PDF·페이지 이미지 캐시를 버립니다
  _pdfDoc = null; _pageImg = {}; _bytes = null; _bytesJob = null; _outDoc = null; _outJob = null;
}
/* v76: 원본 PDF 파일 이름이 바뀌면(계룡↔논산↔세종 등) 반드시 캐시를 버립니다.
   전역 상태가 남아 다른 지사 서식·직인이 보이는 일이 없도록, 문서를 열 때마다 이 함수를 거칩니다. */
var _pdfNameSeen = '';
function syncDocPdf() {
  var n = docPdf();
  if (n !== _pdfNameSeen) { _pdfNameSeen = n; resetDocCache(); }
  return n;
}
function applyDoc(d) {                 // 현재 문서를 CT/CO/FIELDS/PAGES에 물림
  CT = d.ct; CO = d.co || {};
  window.SANMO_BRANCH_PDF = '';        // v76: 수신자 문서는 CT의 지사를 따릅니다(작성 화면에서 넘긴 값을 지움)
  FORM = CT.template ? 'custom' : formOfDoc(CT);
  try { document.title = brandOf() + ' 전자계약'; } catch (e) {}   // v80: 봄다움 문서는 탭 제목도 봄다움
  var jb = FORM === 'sanmo' ? sanmoJisa(CT) : String(CT.branch || '');
  var seenKey = FORM + '|' + jb;   // v47: 같은 양식이라도 업체(지사)가 바뀌면 원본 PDF 캐시를 버립니다 (v76: 산모계약서는 계룡/논산/세종)
  if (FORM_SEEN !== seenKey) resetDocCache();
  FORM_SEEN = seenKey;
  syncDocPdf();                        // v76: 파일 이름까지 비교해 다른 지사 서식이 남지 않게
  if (isCustom()) {
    FIELDS = CustomDoc.fields(CT.template);
    PAGES = (CT.template.pages || []).map(function (x, i) { return i + 1; });
  } else {
    FIELDS = formFieldsOf(FORM, jb);
    PAGES = formPagesOf(FORM, CT.branch);
  }
  _outDoc = null; _outJob = null;
}
function showRecipient(token) {
  var t2 = qs('t2');
  app.innerHTML = '<div class="notice">계약서를 불러오는 중입니다…</div>';
  function onRetry(n, max) {
    app.innerHTML = '<div class="notice">서버 응답이 늦어 다시 불러오는 중입니다… (' + n + '/' + max + ')</div>';
  }
  var jobs = [apiGetWithRetry({ action: 'get', token: token }, onRetry)];
  if (t2) jobs.push(apiGetWithRetry({ action: 'get', token: t2 }).catch(function () { return { ok: false }; }));
  Promise.all(jobs).then(function (res) {
    var r = res[0];
    if (!r || !r.ok) {
      app.innerHTML = '<div class="notice err">' +
        (r && r.error === 'not_found' ? '계약 링크를 찾을 수 없습니다. 담당자에게 다시 받아 주세요.' : '계약서를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.') +
        '</div>';
      return;
    }
    DUO = null; SIG_ONE = ''; STEP = 1; STEPN = 1; _stepA = null;
    S = { checks: {}, signs: {}, opts: {}, texts: {}, filledFirst: false };
    CONSENT_OK = false; CONSENT_AT = '';
    var a = { ct: r.contract, co: r.company || {} };
    var r2 = res[1];
    var b = (r2 && r2.ok && r2.contract && formOfType(r2.contract.type || '') === 'contract')
      ? { ct: r2.contract, co: r2.company || {} } : null;
    if (b) {                             // 계룡 + 논산 동시 발송: 한 링크로 두 문서
      var both = [a, b];
      var todo = both.filter(function (d) { return d.ct.status !== '완료'; });
      if (!todo.length) { applyDoc(a); showDoneBoth(both); return; }
      if (todo.length === 1) { applyDoc(todo[0]); showIntro(); return; }
      DUO = { docs: both }; STEPN = 2;
      applyDoc(both[0]); showIntro(); return;
    }
    applyDoc(a);
    if (CT.templateId && !CT.template) {
      app.innerHTML = '<div class="notice err">문서 양식을 찾을 수 없습니다. 담당자에게 문의해 주세요.</div>';
      return;
    }
    if (CT.status === '완료') { showAlreadyDone(); return; }
    showIntro();
  }).catch(function () {
    app.innerHTML = '<div class="notice err">네트워크 오류로 계약서를 불러오지 못했습니다. 새로고침해 주세요.' +
      '<div style="margin-top:14px"><button class="btn" id="retry">다시 시도</button></div></div>';
    var rb = $('#retry');
    if (rb) rb.addEventListener('click', function () { showRecipient(token); });
  });
}
function showDoneBoth(docs) {            // 두 건 모두 완료
  var rows = docs.map(function (d, i) {
    return '<div class="kv"><span class="k">' + (i + 1) + '단계 문서</span><span class="v">서명 완료' +
      (d.ct.done ? ' · ' + esc(d.ct.done) : '') + '</span></div>';
  }).join('');
  app.innerHTML = '';
  app.appendChild(el('<div>' +
    '<header class="top"><div class="tinfo"><div class="t1">' + esc(docTitle()) + '</div>' +
    '<div class="t2">' + esc(CT.name) + '</div></div></header>' +
    '<div class="wrap">' +
    '<div class="card" style="text-align:center;padding:26px 16px">' +
    '<div style="font-size:38px;line-height:1">✅</div>' +
    '<h2 style="margin-top:10px">이미 서명이 완료된 문서입니다</h2>' +
    '<p class="muted" style="margin:6px 0 0">계약서 모두 서명이 끝났습니다.</p>' +
    '</div>' +
    '<div class="card"><h2>계약 내용</h2>' + rows +
    '<div class="kv"><span class="k">성명</span><span class="v">' + esc(CT.name) + '</span></div>' +
    '<div class="kv"><span class="k">계약기간</span><span class="v">' + esc(CT.start) + ' ~ ' + esc(CT.end) + '</span></div></div>' +
    '<p class="muted small" style="text-align:center">문의: ' + brandOf() + ' 담당자</p></div></div>'));
}
function showAlreadyDone() {
  var parts = String(CT.done || '').split(' ');
  app.innerHTML = '';
  app.appendChild(el(
    '<div>' +
    '<header class="top"><div class="tinfo"><div class="t1">' + esc(docTitle()) + '</div>' +
    '<div class="t2">' + esc(CT.name) + '</div></div></header>' +
    '<div class="wrap">' +
    '<div class="card" style="text-align:center;padding:26px 16px">' +
    '<div style="font-size:38px;line-height:1">✅</div>' +
    '<h2 style="margin-top:10px">이미 서명이 완료된 문서입니다</h2>' +
    '<p class="muted" style="margin:6px 0 0">' + esc(parts[0] || '') + ' ' + esc(parts[1] || '') + ' 완료</p>' +
    '</div>' +
    summaryCard() +
    '<p class="muted small" style="text-align:center">문의: ' + brandOf() + ' 담당자</p></div></div>'));
}
function summaryCard() {
  return '<div class="card"><h2>계약 내용</h2>' +
    '<div class="kv"><span class="k">성명</span><span class="v">' + esc(CT.name) + '</span></div>' +
    '<div class="kv"><span class="k">' + periodLabel() + '</span><span class="v">' + esc(CT.start) + ' ~ ' + esc(CT.end) + '</span></div>' +
    '</div>';
}

/* =============================================================
   문서 도착 안내(랜딩) → 전자서명 동의 → 계약서 작성
   이폼사인 서명 전 단계 화면을 그대로 옮긴 흐름
   ============================================================= */
var CONSENT_OK = false, CONSENT_AT = '';

function docTitle() {                 // 수신자에게 보이는 문서 제목 — 지사명 없이
  if (/세종/.test(String((CT && CT.type) || ''))) return '관리사님 계약서식';   // v47: 세종(봄다움)도 제목에 지사명을 넣지 않습니다
  return CT.type || (isClose() ? '서비스 종료안내문' : (isSanmo() ? '산모계약서' : '관리사님 계약서식'));
}
function docTitleDuo() { return docTitle(); }
function periodLabel() { return isClose() ? '서비스기간' : '계약기간'; }
function fmtYMD(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function deadlineOf() {   // 문서 제출 기한: 생성일 + 7일
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(CT.created || ''));
  var d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
  d.setDate(d.getDate() + 7);
  return d;
}

function showIntro() {
  var dl = deadlineOf(), late = fmtYMD(dl) < fmtYMD(new Date());
  app.innerHTML = '';
  app.appendChild(el('<div class="intro">' +
    '<div class="brandbar"><span class="mark">' + (isSejongDoc() ? '봄' : '가') + '</span><span class="bn">' + brandOf() + '</span></div>' +
    '<div class="pad">' +
    '<h1>검토할 문서가 도착하였습니다.</h1>' +
    '<p class="lead">' + esc(docTitle()) + ' 내용을 검토하시고, 작성 후 전송해 주세요.</p>' +
    (DUO ? '<p class="hint" style="color:var(--brand);font-weight:700;line-height:1.6">' +
      '계약서 <b>2건</b>을 한 번에 작성합니다.<br>' +
      '1단계 → 2단계 순서로 진행되고, 서명은 <b>한 번만</b> 하시면 두 문서에 모두 적용됩니다.</p>' : '') +
    '<p class="hint">아래 <b>문서 검토 및 작성</b> 버튼을 눌러 문서를 검토하세요.</p>' +
    '<p class="deadline' + (late ? ' late' : '') + '">문서 제출 기한은 <b>' + fmtYMD(dl) + '</b>까지입니다.' +
    (late ? '<br>기한이 지났습니다. 담당자에게 문의해 주세요.' : '') + '</p>' +
    '<button class="bigbtn" id="startBtn">문서 검토 및 작성</button>' +
    '<div class="summary">' +
    '<div class="row"><span class="k">문서 제목 :</span><span class="v">' + esc(DUO ? docTitleDuo() : docTitle()) + '</span></div>' +
    '<div class="row"><span class="k">보낸 사람 :</span><span class="v">' + brandOf() + '</span></div>' +
    '<div class="row"><span class="k">수신인 :</span><span class="v">' + esc(CT.name) + '님</span></div>' +
    (isClose() && (CT.prefill || {}).voucher ? '<div class="row"><span class="k">이용유형 :</span><span class="v">' + esc(CT.prefill.voucher) + ((CT.prefill || {}).term ? ' · ' + esc(CT.prefill.term) : '') + '</span></div>' : '') +
    '<div class="row"><span class="k">' + periodLabel() + ' :</span><span class="v">' + esc(CT.start) + ' ~ ' + esc(CT.end) + '</span></div>' +
    '</div>' +
    '<div class="policy">' +
    '<h3>개인정보처리방침</h3>' +
    '<h4>* 링크를 다른 사람에게 공유하지 마십시오.</h4>' +
    '<p>이 링크는 ' + esc(CT.name) + '님에게 보낸 문서 링크입니다. 수신인 외 다른 사람이 열람하여 발생하는 문제에 대해서는 ' + brandOf() + '가 책임지지 않습니다.</p>' +
    '<h4>* 어떻게 작성해야 하나요?</h4>' +
    '<p>위 <b>문서 검토 및 작성</b> 버튼을 클릭하면 문서 작성 화면으로 이동합니다. 표시된 입력 항목에 동의 및 서명을 진행해 주세요.</p>' +
    '<h4>* 버튼을 눌러도 문서가 보이지 않습니다.</h4>' +
    '<p>문서 작성 유효기간이 만료되었거나 문서가 수정 중일 수 있습니다. 문서를 보낸 사람에게 문의하십시오.</p>' +
    '</div>' +
    '<div class="foot">' + brandOf() + ' · 전자계약</div>' +
    '</div></div>'));
  $('#startBtn').addEventListener('click', function () {
    buildRecipientUi();     // 실제 계약서 화면(하단 바는 동의 전 비활성)
    showConsent();          // 서명 전 전자문서·전자서명 동의
  });
  window.scrollTo(0, 0);
}

/* 전자문서 및 전자서명 사용 동의 패널 (문서 화면 위 상단 오버레이) */
function showConsent() {
  var old = $('#consent'); if (old) old.remove();
  var ov = el('<div class="consent" id="consent">' +
    '<div class="cbox">' +
    '<div class="chead">' + esc(DUO ? docTitleDuo() : docTitle()) + '</div>' +
    '<div class="cbody">' +
    '<p class="cq">전자문서 및 전자서명 사용 동의서를 확인하시고 동의 여부를 체크해 주세요.</p>' +
    '<label class="ck" id="ck"><input type="checkbox" id="ckin"><span class="bx"></span>' +
    '<span class="ct">전자문서 및 전자서명 사용에 동의합니다.</span></label>' +
    '<button class="more" id="cmore">[자세히 보기]</button>' +
    '<div class="crow"><button class="btn gray" id="cgo" disabled>계속</button></div>' +
    '</div></div>' +
    '</div>');
  document.body.appendChild(ov);
  var ck = $('#ckin', ov), go = $('#cgo', ov);
  ck.addEventListener('change', function () {
    $('#ck', ov).classList.toggle('on', ck.checked);
    go.disabled = !ck.checked;
    go.className = 'btn' + (ck.checked ? '' : ' gray');
  });
  $('#cmore', ov).addEventListener('click', showConsentDetails);
  go.addEventListener('click', function () {
    if (!ck.checked) return;
    CONSENT_OK = true; CONSENT_AT = todayParts().y + '-' + pad2(todayParts().m) + '-' + pad2(todayParts().d) +
      ' ' + pad2(new Date().getHours()) + ':' + pad2(new Date().getMinutes()) + ':' + pad2(new Date().getSeconds());
    ov.remove();
    updateBar();
    api({ action: 'consent', token: CT.token, at: CONSENT_AT, ua: navigator.userAgent }).catch(function () { });
    var wrap = $('#docwrap'); if (wrap) wrap.scrollTop = 0;
    window.scrollTo(0, 0);
  });
}

function showConsentDetails() {
  var s = el('<div class="sheet" id="lawsheet"><div class="panel lawpanel">' +
    '<h3>전자문서 및 전자서명 안내</h3>' +
    '<div class="law">' +
    '<h4>전자문서 및 전자서명의 효력</h4>' +
    '<p>· 「전자문서 및 전자거래 기본법」 제4조에 따라 전자문서는 다른 법령에 특별한 규정이 있는 경우를 제외하고 문서로서의 효력이 인정됩니다.</p>' +
    '<p>· 같은 법 제7조에 따라 전자문서는 작성자 등의 명의로 작성된 것임이 표시되고 그 내용을 확인할 수 있는 상태로 송신·수신된 경우 작성자 등의 의사표시가 기재된 것으로 봅니다.</p>' +
    '<p>· 「전자서명법」 제3조에 따라 전자서명은 다른 법령에 특별한 규정이 있는 경우를 제외하고 서명 또는 서명날인과 같은 효력을 가집니다.</p>' +
    '<p>· 이 계약의 전자서명은 수신인 본인이 직접 작성하며, 동의·작성·제출 일시와 접속 환경이 기록·보관됩니다.</p>' +
    '<h4>이용 안내</h4>' +
    '<p>· 링크는 수신인 본인만 열람해 주세요. 다른 사람과 공유하지 마십시오.</p>' +
    '<p>· 서명을 제출한 뒤에는 수정이 어려우니 입력 내용을 다시 한 번 확인해 주세요.</p>' +
    '<p>· 문의: ' + brandOf() + ' 담당자</p>' +
    '</div>' +
    '<div style="margin-top:14px"><button class="btn" id="lawok">확인</button></div>' +
    '</div></div>');
  document.body.appendChild(s);
  s.querySelector('#lawok').addEventListener('click', function () { s.remove(); });
  s.addEventListener('click', function (e) { if (e.target === s) s.remove(); });
}

function buildRecipientUi() {
  if (isCustom()) {                 // 워드형 양식 — A4 페이지 문서
    CustomDoc.buildRecipient();
    return;
  }
  PAGES = formPagesOf(FORM, CT.branch);
  fieldEls = {}; pageEls = {};
  app.innerHTML = '';
  var top = el(
    '<header class="top">' +
    '<div class="tinfo"><div class="t1">' + (DUO ? '<span style="color:var(--brand)">' + STEP + '/' + STEPN + '</span> ' : '') + esc(docTitle()) + '</div>' +
    '<div class="t2">' + esc(CT.name) + ' · ' + esc(CT.start) + '~' + esc(CT.end) + '</div></div>' +
    '<div class="zoom"><button data-z="1" class="on">맞춤</button><button data-z="1.5">확대</button><button data-z="2.1">크게</button></div>' +
    '</header>');
  app.appendChild(top);
  if (DUO) {
    app.appendChild(el('<div class="duonote">' +
      (STEP === 1
        ? '<b>계약서 2건이 함께 작성됩니다.</b> 공통 1쪽(개인정보 동의·서명)은 한 번만 작성하면 두 계약서에 똑같이 반영됩니다. 서명은 1회만 해 주세요.'
        : '<b>2단계 계약서</b>입니다. 1쪽은 1단계에서 작성한 내용이 그대로 반영되었습니다. 다른 부분만 확인·체크해 주세요.') +
      '</div>'));
  }

  var wrap = el('<div class="docwrap" id="docwrap"><div class="pages" id="pages"></div></div>');
  app.appendChild(wrap);

  if (!PREVIEW) {
  var bar = el(
    '<div class="bottombar" id="bar">' +
    '<div class="prog"><div class="pl" id="pl">필수 입력 항목 <span>(0/' + reqFields().length + ')</span></div><div class="pips" id="pips"></div></div>' +
    '<button id="nextBtn">입력 시작</button>' +
    '</div>');
  app.appendChild(bar);
  }
  app.appendChild(el('<div class="loading" id="load"><div class="spin"></div><div>원본 계약서를 불러오는 중입니다…</div></div>'));

  Promise.all(PAGES.map(function (p) { return pageImage(p); })).then(function (imgs) {
    var pv = $('#pages', app); if (!pv) return;   // v60: 지금 화면(미리보기·수신자) 안의 #pages만
    pv.innerHTML = '';
    var wrapEl = pv;
    PAGES.forEach(function (pno, i) {
      var page = el('<div class="page" data-p="' + pno + '"><img class="pgimg" alt="계약서 ' + (i + 1) + '쪽">' +
        '<div class="ovl"></div><div class="pglabel">' + (i + 1) + ' / ' + PAGES.length + '</div></div>');
      page.querySelector('img').src = imgs[i];
      wrapEl.appendChild(page);
      pageEls[pno] = page;
      var ovl = page.querySelector('.ovl');
      FIELDS.filter(function (f) { return f.p === pno; }).forEach(function (f) { ovl.appendChild(buildField(f)); });
    });
    var l = $('#load', app); if (l) l.remove();
    layoutDoc();
    updateBar();
    if (PREVIEW) {
      if (REPLY_SIG_PAINT) {                 // 회신 확인 — 받은 서명을 서명란에 그대로 그립니다
        signFieldIds().forEach(function (id) { if (S.signs[id]) paintSignNode(id, S.signs[id]); });
      }
      bindZoom(); return;                    // 미리보기에서는 제출 준비·입력 연결을 하지 않습니다
    }
    bindUi();
    if (SIG_ONE) {          // 2단계 문서에는 1단계 서명을 그대로 적용
      signFieldIds().forEach(function (id) { S.signs[id] = SIG_ONE; paintSignNode(id, SIG_ONE); });
      updateBar();
    }
    // 관리사가 문서를 읽고 서명하는 동안 최종 PDF 베이스를 미리 만들어 둔다(제출 대기 최소화)
    var warm = function () { prepareOut().catch(function () { }); };
    if (window.requestIdleCallback) requestIdleCallback(warm, { timeout: 2500 });
    else setTimeout(warm, 800);
  }).catch(function () {
    var l = $('#load', app);
    if (l) l.innerHTML = '<div class="notice err">원본 계약서를 불러오지 못했습니다. 새로고침해 주세요.</div>';
  });
}

function buildField(f) {
  var styles = 'left:' + (f.x / PW * 100).toFixed(4) + '%;top:' + (f.y / PH * 100).toFixed(4) + '%;' +
    'width:' + (f.w / PW * 100).toFixed(4) + '%;height:' + (f.h / PH * 100).toFixed(4) + '%;';
  var node;
  if (f.t === 'text') {
    node = el('<div class="f txt' + (f.padr ? ' ta-r' : '') + (f.ctr ? ' ta-c' : '') + '" style="' + styles + '"><span class="val"></span></div>');
    var v = valOf(f, CT);
    node.querySelector('.val').textContent = v;
    node.title = v;
  } else if (f.t === 'radio') {
    node = el('<div class="f radio" style="' + styles + '"></div>');
    f.rows.forEach(function (ry, i) {
      var o = el('<div class="opt"><span class="box"></span></div>');
      if (S.opts[f.id] === i) o.classList.add('on');   // 회신 확인 — 수신자가 고른 항목 표시
      o.addEventListener('click', function () { pickOpt(f, i); });
      node.appendChild(o);
    });
  } else if (f.t === 'area') {
    node = el('<div class="f area' + (S.texts[f.id] ? ' on' : '') + '" style="' + styles + '">' +
      '<span class="ph">눌러서 의견을 입력해 주세요 (선택)</span><span class="val">' + esc(S.texts[f.id] || '') + '</span></div>');
    node.addEventListener('click', function () { openArea(f); });
  } else if (f.t === 'check') {
    node = el('<div class="f chk" style="' + styles + '" role="checkbox" aria-checked="' + (S.checks[f.id] ? 'true' : 'false') + '">' +
      '<span class="box"></span>' +
      '<svg viewBox="0 0 24 24" fill="none"><path d="M4.5 12.6 L9.6 18 L19.6 5.6" stroke="#0f5fa8" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '<span class="hit"></span></div>');
    if (S.checks[f.id]) node.classList.add('on');
    node.addEventListener('click', function () {
      S.checks[f.id] = !S.checks[f.id];
      node.classList.toggle('on', !!S.checks[f.id]);
      node.setAttribute('aria-checked', S.checks[f.id] ? 'true' : 'false');
      updateBar();
    });
  } else {
    node = el('<div class="f sign" style="' + styles + '" role="button" tabindex="0">' +
      '<span class="box"></span><span class="lbl">서명</span><img alt=""></div>');
    node.addEventListener('click', function () { openSignPad(f); });
    node.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSignPad(f); } });
  }
  node.setAttribute('data-f', f.id);
  fieldEls[f.id] = node;
  return node;
}

/* 모니터링 문항: 한 문항(그룹) 안에서 하나만 선택 */
function pickOpt(f, i) {
  S.opts[f.id] = i;
  var n = fieldEls[f.id];
  if (n) {
    Array.prototype.forEach.call(n.children, function (o, j) { o.classList.toggle('on', j === i); });
  }
  updateBar();
}
function openArea(f) {
  var sheet = el('<div class="sheet"><div class="panel">' +
    '<h3>이용자 의견</h3>' +
    '<div class="muted small">만족하셨던 점, 불편하셨던 점을 자유롭게 적어 주세요. (선택)</div>' +
    '<textarea class="areainput" id="areaIn" rows="6" placeholder="예: 관리사님이 친절하셨고 신생아 돌봄에 큰 도움이 되었습니다."></textarea>' +
    '<div class="row2" style="margin-top:10px"><button class="btn gray" id="cancel">취소</button><button class="btn" id="ok">입력 완료</button></div>' +
    '</div></div>');
  document.body.appendChild(sheet);
  var ta = sheet.querySelector('#areaIn');
  ta.value = S.texts[f.id] || '';
  setTimeout(function () { try { ta.focus(); } catch (e) { } }, 80);
  sheet.querySelector('#cancel').addEventListener('click', function () { sheet.remove(); });
  sheet.querySelector('#ok').addEventListener('click', function () {
    S.texts[f.id] = ta.value.trim();
    paintArea(f);
    sheet.remove();
    updateBar();
  });
}
function paintArea(f) {
  var n = fieldEls[f.id]; if (!n) return;
  var v = S.texts[f.id] || '';
  n.querySelector('.val').textContent = v;
  n.classList.toggle('on', !!v);
  layoutArea(f, n);
}

function layoutDoc() {
  if (isCustom()) {                 // 워드형·서식형 양식은 페이지 축소 배율만 맞춥니다
    if (window.OverlayDoc && CT && OverlayDoc.isOverlay(CT.template)) OverlayDoc.layout(app);
    else CustomDoc.layout(app);
    return;
  }
  var wrap = $('#docwrap', app); if (!wrap) return;
  var avail = Math.min(wrap.clientWidth - 20, 660);
  var zb = (app || document).querySelector('.zoom button.on');
  var zoom = zb ? (parseFloat(zb.getAttribute('data-z')) || 1) : 1;
  pageW = Math.max(240, Math.round(avail * zoom));
  var k = pageW / PW;
  Object.keys(pageEls).forEach(function (p) { pageEls[p].style.setProperty('--pw', pageW + 'px'); pageEls[p].style.setProperty('--k', k); });
  FIELDS.forEach(function (f) {
    var n = fieldEls[f.id]; if (!n) return;
    if (f.t === 'text') {
      var v = valOf(f, CT);
      var size = fitFont(v, f.w, f.h);
      var sp = n.querySelector('.val');
      sp.style.fontSize = (size * k).toFixed(2) + 'px';
      if (f.padr) n.style.paddingRight = (f.padr * k).toFixed(2) + 'px';
    } else if (f.t === 'radio') {
      layoutRadio(f, n, k);
    } else if (f.t === 'area') {
      layoutArea(f, n);
    }
  });
}
function layoutRadio(f, n, k) {
  /* f.bx/bw/bh = 원본 PDF의 □ 네모 칸, f.rows[i] = 그 칸의 세로 중심 */
  var wpx = f.bw * k, hpx = f.bh * k;
  var left = (f.bx - f.x) * k;
  var pitch = 1e9;
  for (var i = 1; i < f.rows.length; i++) {
    var d = Math.abs(f.rows[i] - f.rows[i - 1]);
    if (d > 0 && d < pitch) pitch = d;
  }
  if (!isFinite(pitch) || pitch === 1e9) pitch = f.gap || 16;
  // 한 줄 높이가 옆 줄 간격을 넘으면 위 줄 선택을 가로채므로 간격 안으로 제한
  var rowH = pitch * k * 0.96;
  Array.prototype.forEach.call(n.children, function (o, i) {
    var cy = (f.rows[i] - f.y) * k;
    o.style.top = (cy - rowH / 2).toFixed(2) + 'px';
    o.style.height = rowH.toFixed(2) + 'px';
    var box = o.querySelector('.box');
    box.style.width = wpx.toFixed(2) + 'px';
    box.style.height = hpx.toFixed(2) + 'px';
    box.style.left = left.toFixed(2) + 'px';
  });
}
function layoutArea(f, n) {
  var wrapEl = $('#docwrap');
  var k = wrapEl ? (pageW / PW) : 0.6;
  var sp = n.querySelector('.val'), ph = n.querySelector('.ph');
  if (sp) { sp.style.fontSize = (10.5 * k).toFixed(2) + 'px'; sp.style.lineHeight = '1.5'; }
  if (ph) { ph.style.fontSize = (10 * k).toFixed(2) + 'px'; }
  n.classList.toggle('on', !!S.texts[f.id]);
}

function bindUi() {
  var btn = $('#nextBtn', app); if (!btn) return;
  btn.addEventListener('click', function () {
    if (doneCount() === reqFields().length) {
      if (DUO && STEP === 1) { goStep2(); return; }
      openSubmitSheet(); return;
    }
    goNext();
  });
  bindZoom();
  var rt;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(layoutDoc, 120); });
}
function bindZoom() {
  (app || document).querySelectorAll('.zoom button').forEach(function (b) {
    b.addEventListener('click', function () {
      (app || document).querySelectorAll('.zoom button').forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      layoutDoc();
    });
  });
}

function updateBar() {
  var req = reqFields(), done = 0;
  req.forEach(function (f) { if (isDone(f)) done++; });
  var pl = $('#pl', app), pips = $('#pips', app), btn = $('#nextBtn', app);
  if (!pl) return;
  pl.innerHTML = '필수 입력 항목 <span>(' + done + '/' + req.length + ')</span>';
  var html = '';
  for (var i = 0; i < req.length; i++) html += '<i class="' + (i < done ? 'on' : '') + '"></i>';
  pips.innerHTML = html;
  var all = done === req.length;
  btn.textContent = all
    ? (DUO ? (STEP === 1 ? '다음 · 2단계 계약서' : '작성 완료 · 2건 제출하기') : '작성 완료 · 제출하기')
    : (done === 0 ? '입력 시작' : '다음 항목');
  btn.disabled = !CONSENT_OK;      // 전자서명 동의 전에는 시작할 수 없음
  refreshBlankMarks();             // v57: 공란 안내를 띄운 뒤 칸을 채우면 빨간 표시가 하나씩 사라집니다
}

function nextUnfilled() {
  var req = reqFields().slice().sort(function (a, b) {
    if (a.p !== b.p) return PAGES.indexOf(a.p) - PAGES.indexOf(b.p);
    if (Math.abs(a.y - b.y) > 6) return a.y - b.y;
    return a.x - b.x;
  });
  for (var i = 0; i < req.length; i++) if (!isDone(req[i])) return req[i];
  return null;
}
function goNext() {
  var f = nextUnfilled();
  if (!f) { openSubmitSheet(); return; }
  var n = fieldEls[f.id];
  n.scrollIntoView({ behavior: 'smooth', block: 'center' });
  n.classList.add('flash');
  setTimeout(function () { n.classList.remove('flash'); }, 2400);
  if (f.t === 'sign') setTimeout(function () { openSignPad(f); }, 420);
}

/* 1단계(계룡) 완료 → 2단계(논산)로 이어서 */
function goStep2() {
  if (_submitting) return;
  _submitting = true;
  showLoading('1단계 계약서를 준비하고 있어요', '이어서 2단계 계약서가 열립니다. 창을 닫지 말아 주세요');
  var aState = pickState(CT, S), aConsent = CONSENT_AT, aCT = CT, aPages = PAGES.slice(0);
  var t0 = Date.now();
  buildFirstDuoPdf().then(function (outA) {
    _stepA = {
      token: aCT.token, st: aState, consentAt: aConsent, branch: aCT.branch,
      doc: outA, pages: aPages, ms: Date.now() - t0, pdf: ''
    };
    var d = DUO.docs[1];
    STEP = 2;
    applyDoc(d);
    hideLoading(); _submitting = false;
    buildRecipientUi();
    window.scrollTo(0, 0);
    toast('1단계 완료 · 2단계는 다른 부분만 확인하고 서명 없이 제출하면 됩니다');
  }).catch(function (e) {
    hideLoading(); _submitting = false;
    toast('1단계 계약서를 준비하지 못했습니다. 다시 시도해 주세요');
    console.error(e);
  });
}

/* ---------------- 서명: 한 번 서명하면 서명란 전체에 적용 ---------------- */
function signFieldIds() {
  return reqFields().filter(function (f) { return f.t === 'sign' && f.all !== false; }).map(function (f) { return f.id; });
}
function paintSignNode(id, data) {
  var n = fieldEls[id]; if (!n) return;
  var im = n.querySelector('img'); if (im) im.src = data;
  n.classList.add('on');
  n.classList.remove('flash');
}
function applySignAll(data, fromId) {
  SIG_ONE = data;                  // 두 지사 문서에 같이 심을 서명
  var ids = signFieldIds();
  if (!ids.length && fromId) ids = [fromId];
  ids.forEach(function (id) { S.signs[id] = data; paintSignNode(id, data); });
  if (fromId && ids.indexOf(fromId) < 0 && fieldEls[fromId]) {   // 일괄 적용을 끈 서명란은 그 칸에만
    S.signs[fromId] = data; paintSignNode(fromId, data);
    ids = ids.concat([fromId]);
  }
  return ids.length;
}
function afterSignApply() {
  updateBar();
  var ids = signFieldIds();
  var left = reqFields().filter(function (f) { return !isDone(f); });
  if (!left.length) {
    toast(DUO && STEP === 1
      ? '1단계 서명 완료 · [다음 · 2단계 계약서]를 누르면 2단계 서명란에도 자동 적용됩니다'
      : '필수 항목을 모두 채웠습니다. 제출해 주세요.');
    return;
  }
  toast(DUO && STEP === 1
    ? '서명을 서명란 ' + ids.length + '곳에 적용했습니다 (2단계 계약서에도 자동 적용)'
    : '서명을 서명란 ' + ids.length + '곳에 모두 적용했습니다');
  var nf = nextUnfilled();
  if (nf && nf.t === 'check') {
    var n = fieldEls[nf.id];
    if (n) setTimeout(function () {
      n.scrollIntoView({ behavior: 'smooth', block: 'center' });
      n.classList.add('flash');
      setTimeout(function () { n.classList.remove('flash'); }, 2400);
    }, 380);
  }
}

/* ---------------- 서명 패드 ---------------- */
function openSignPad(f) {
  var title = isCustom() ? ((f && f.label) || '서명')
    : isClose() ? '산모 확인 서명'
      : (isSanmo() ? '이용자(산모) 서명'
        : (f.p === 1 ? '개인정보 동의 서명' : ((f.p === 2 || f.p === 3) ? '보안각서 서명' : '계약서 서명')));
  var signN = signFieldIds().length || 1;
  var sheet = el('<div class="sheet"><div class="panel">' +
    '<h3>' + title + '</h3>' +
    '<div class="muted small">아래 칸에 손글씨로 서명해 주세요.' +
    (signN > 1 ? ' 한 번만 서명하면 서명란 <b>' + signN + '곳</b>에 모두 적용됩니다.' : '') + '</div>' +
    '<div class="padwrap"><canvas></canvas><div class="ph">여기에 서명</div></div>' +
    '<div class="hintline"><button class="linkbtn" id="clr">다시 쓰기</button>' +
    (Object.keys(S.signs).length ? '<button class="linkbtn" id="reuse" style="color:var(--brand)">최근 서명 그대로</button>' : '') +
    '<span class="muted small">' + esc(CT.name) + ' 님</span></div>' +
    '<div class="row2" style="margin-top:10px"><button class="btn gray" id="cancel">취소</button><button class="btn" id="ok">서명 완료</button></div>' +
    '</div></div>');
  document.body.appendChild(sheet);

  var cv = sheet.querySelector('canvas'), wrap = sheet.querySelector('.padwrap'), ph = sheet.querySelector('.ph');
  var ctx = cv.getContext('2d'), dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  var drawn = false, drawing = false, last = null, prevMid = null;
  var LW = 3.4;
  function resize() {
    var r = wrap.getBoundingClientRect();
    var w = Math.max(200, r.width), h = 230;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#111'; ctx.fillStyle = '#111';
    ctx.lineWidth = LW; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    drawing = false; last = null; prevMid = null;
  }
  setTimeout(resize, 30);
  function pos(e) {
    var r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left), y: (e.clientY - r.top) };
  }
  cv.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button > 0) return;
    e.preventDefault();
    drawing = true; drawn = true; ph.style.display = 'none';
    try { cv.setPointerCapture(e.pointerId); } catch (_) { }
    last = pos(e); prevMid = { x: last.x, y: last.y };
    // 살짝 눌렀다 떼도 점이 찍히도록 시작점에 둥근 점
    ctx.beginPath(); ctx.arc(last.x, last.y, Math.max(1.7, LW / 2), 0, Math.PI * 2); ctx.fill();
  });
  cv.addEventListener('pointermove', function (e) {
    if (!drawing || !last) return;
    e.preventDefault();
    var p = pos(e);
    var dx = p.x - last.x, dy = p.y - last.y;
    if ((dx * dx + dy * dy) < 0.04) return;   // 같은 자리 반복 이벤트 무시
    var mid = { x: (last.x + p.x) / 2, y: (last.y + p.y) / 2 };
    // 이전 중간점 → 현재 점(제어점) → 새 중간점 : 빈틈 없는 연속 곡선
    ctx.beginPath();
    ctx.moveTo(prevMid.x, prevMid.y);
    ctx.quadraticCurveTo(last.x, last.y, mid.x, mid.y);
    ctx.stroke();
    prevMid = mid; last = p;
  });
  function endStroke(e) {
    if (!drawing) return;
    drawing = false;
    if (last && prevMid) {
      // 마지막 중간점에서 실제 마지막 점까지 마저 이어 붙임
      ctx.beginPath(); ctx.moveTo(prevMid.x, prevMid.y); ctx.lineTo(last.x, last.y); ctx.stroke();
    }
    last = null; prevMid = null;
  }
  cv.addEventListener('pointerup', endStroke);
  cv.addEventListener('pointercancel', endStroke);
  cv.addEventListener('pointerleave', endStroke);
  cv.addEventListener('lostpointercapture', endStroke);

  sheet.querySelector('#clr').addEventListener('click', function () { resize(); drawn = false; ph.style.display = ''; });
  sheet.querySelector('#cancel').addEventListener('click', function () { sheet.remove(); });
  var reuseBtn = sheet.querySelector('#reuse');
  if (reuseBtn) reuseBtn.addEventListener('click', function () {
    var key = Object.keys(S.signs)[0];
    if (!key) return;
    sheet.remove();
    applySignAll(S.signs[key], f.id);
    afterSignApply();
  });
  sheet.querySelector('#ok').addEventListener('click', function () {
    if (!drawn) { toast('서명을 먼저 해 주세요'); return; }
    var data = trimCanvas(cv);
    if (!data) { toast('서명을 먼저 해 주세요'); return; }
    /* v67: 아주 작은 점만 찍으면 서버가 서명으로 받지 않습니다(내부 기준 250자).
       그대로 보내면 '필수 7/7'인데도 제출이 실패해 원인을 알 수 없으므로, 여기서 먼저 알려 줍니다. */
    if (data.length < 400) { toast('서명이 너무 작습니다. 칸 안에 조금 더 크게 서명해 주세요'); return; }
    sheet.remove();
    applySignAll(data, f.id);
    afterSignApply();
  });
  sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.remove(); });
}
function trimCanvas(cv) {
  var w = cv.width, h = cv.height;
  var ctx = cv.getContext('2d');
  var d = ctx.getImageData(0, 0, w, h).data;
  var minX = w, minY = h, maxX = -1, maxY = -1;
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var i = (y * w + x) * 4;
      if (d[i] < 200 || d[i + 1] < 200 || d[i + 2] < 200) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  var padX = Math.max(6, Math.round((maxX - minX) * 0.06));
  var padY = Math.max(6, Math.round((maxY - minY) * 0.12));
  minX = Math.max(0, minX - padX); minY = Math.max(0, minY - padY);
  maxX = Math.min(w - 1, maxX + padX); maxY = Math.min(h - 1, maxY + padY);
  var cw = maxX - minX + 1, ch = maxY - minY + 1;
  var out = document.createElement('canvas');
  out.width = cw; out.height = ch;
  var octx = out.getContext('2d');
  octx.drawImage(cv, minX, minY, cw, ch, 0, 0, cw, ch);
  // 흰 배경을 투명하게 (문서 위에 잉크만 얹히도록)
  var im = octx.getImageData(0, 0, cw, ch), d = im.data;
  for (var p = 0; p < d.length; p += 4) {
    var a = 255 - Math.min(d[p], d[p + 1], d[p + 2]);
    if (a < 14) { d[p + 3] = 0; continue; }
    d[p] = 18; d[p + 1] = 18; d[p + 2] = 22;
    d[p + 3] = Math.min(255, Math.round(a * 1.35));
  }
  octx.putImageData(im, 0, 0);
  return out.toDataURL('image/png');
}

/* ---------------- 제출 ---------------- */
function openSubmitSheet() {
  var req = reqFields(), miss = req.filter(function (f) { return !isDone(f); });
  if (miss.length) {               // v57: 공란은 항목 이름으로 알려 주고 제출하지 않습니다
    showRecipientBlanks(miss);
    return;
  }
  hideBlankNote();
  var sheet = el('<div class="sheet"><div class="panel">' +
    '<h3>서명을 제출할까요?</h3>' +
    '<div class="muted small">제출하면 계약서 원본에 입력한 내용과 서명이 그대로 합성되어 저장됩니다.</div>' +
    '<div class="card" style="margin:14px 0 0;padding:12px">' +
    '<div class="kv"><span class="k">문서</span><span class="v">' + esc(CT.type || '관리사님 계약서식') + (DUO ? ' (2건)' : '') + '</span></div>' +
    '<div class="kv"><span class="k">성명</span><span class="v">' + esc(CT.name) + '</span></div>' +
    '<div class="kv"><span class="k">' + periodLabel() + '</span><span class="v">' + esc(CT.start) + ' ~ ' + esc(CT.end) + '</span></div>' +
    '<div class="kv"><span class="k">서명</span><span class="v">' + (DUO ? '두 문서 서명란에 동시 적용' : req.length + '개 항목 완료') + '</span></div>' +
    '</div>' +
    '<div class="row2" style="margin-top:14px"><button class="btn gray" id="cancel">취소</button>' +
    '<button class="btn" id="ok">서명 제출</button></div>' +
    '</div></div>');
  document.body.appendChild(sheet);
  sheet.querySelector('#cancel').addEventListener('click', function () { sheet.remove(); });
  sheet.querySelector('#ok').addEventListener('click', function () { sheet.remove(); doSubmit(); });
}

function showLoading(text, sub) {
  var l = $('#load');
  if (!l) { l = el('<div class="loading" id="load"></div>'); document.body.appendChild(l); }
  l.innerHTML = '<div class="spin"></div><div>' + esc(text) + '</div>' + (sub ? '<div class="muted small">' + esc(sub) + '</div>' : '');
}
function hideLoading() { var l = $('#load'); if (l) l.remove(); }

/* v47.2: 서버는 '관리사님 계약서식' 문서에 서명 5곳(sig1~sig5)을 요구합니다.
   세종(봄다움) 계약서는 서명이 3곳뿐이라, 같은 서명을 남는 자리(sig4·sig5)에 함께 보내
   서버 검사를 통과시킵니다 — 문서에 그려지는 서명은 3곳 그대로입니다. */
function serverSignsOf(st) {
  if (!isSejong()) return st.signs;
  var sg = {};
  Object.keys(st.signs || {}).forEach(function (k) { sg[k] = st.signs[k]; });
  var any = sg.sig1 || sg.sig2 || sg.sig3 || '';
  if (!sg.sig4) sg.sig4 = any;
  if (!sg.sig5) sg.sig5 = any;
  return sg;
}
function doSubmit() {
  if (_submitting) return;
  /* v57: 서버로 보내기 전에 한 번 더 확인 — 공란이 있으면 저장(발송)하지 않습니다 */
  var leftMiss = reqFields().filter(function (f) { return !isDone(f); });
  if (leftMiss.length) { showRecipientBlanks(leftMiss); return; }
  _submitting = true;
  var curCT = CT, curState = pickState(CT, S), curConsent = CONSENT_AT;
  showLoading(DUO ? '문서 2건을 저장하고 있어요' : '문서를 저장하고 있어요',
    DUO ? '서명 1장으로 2건을 서버에 저장합니다. 5~10초 걸립니다. 창을 닫지 말아 주세요' : '3~5초면 끝납니다. 창을 닫지 말아 주세요');
  var tStart = Date.now(), tBuild = 0;
  var builder = (DUO && _stepA && _stepA.doc) ? buildSecondPdf(_stepA) : buildFinalPdf();
  builder.then(function (b64) {
    tBuild = Date.now() - tStart;
    // 1단계 문서는 2단계 PDF가 1쪽을 복사해 간 뒤에 직렬화한다(pdf-lib: 저장 후 복사 불가)
    var sealA = (DUO && _stepA && _stepA.doc && !_stepA.pdf)
      ? _stepA.doc.saveAsBase64().then(function (a64) { _stepA.pdf = a64; })
      : Promise.resolve();
    return sealA.then(function () {
    var jobs = [];
    if (DUO && _stepA) jobs.push({ token: _stepA.token, pdf: _stepA.pdf, st: _stepA.st, consentAt: _stepA.consentAt, branch: _stepA.branch });
    jobs.push({ token: curCT.token, pdf: b64, st: curState, consentAt: curConsent, branch: curCT.branch });
    // 두 건은 서로 다른 문서이므로 동시에 올린다(순서대로 하면 대기 시간이 2배)
    return Promise.all(jobs.map(function (j) {
      var t1 = Date.now();
      return api({
        action: 'submit', token: j.token,
        checks: j.st.checks, signs: serverSignsOf(j.st), opts: j.st.opts, texts: j.st.texts,
        consentAt: j.consentAt, pdf: j.pdf, ua: navigator.userAgent
      }).then(function (r) {
        return { branch: j.branch, ok: !!(r && r.ok), doneAt: (r && r.doneAt) || '', error: (r && r.error) || '', ms: Date.now() - t1 };
      }).catch(function (e) {
        return { branch: j.branch, ok: false, doneAt: '', error: String((e && (e.message || e)) || 'network'), ms: Date.now() - t1 };
      });
    }));
    });
  }).then(function (results) {
    hideLoading(); _submitting = false;
    try {
      window.__duoTiming = {
        aBuild: (_stepA && _stepA.ms) || 0, bBuild: tBuild,
        uploads: results.map(function (x) { return { branch: x.branch, ms: x.ms, ok: x.ok }; }),
        total: Date.now() - tStart, duo: !!DUO
      };
      console.log('[esign] 저장 시간', window.__duoTiming);
    } catch (e) { }
    var bad = results.filter(function (x) { return !x.ok; });
    if (!bad.length) {
      CT.status = '완료'; CT.done = results[results.length - 1].doneAt || '';
      showDone(results);
      return;
    }
    try { console.warn('[esign] 제출 실패', results); } catch (e) { }
    if (results.length === 1) {
      toast(submitErrorText(bad[0].error));
      return;
    }
    showSubmitPartial(results);
  }).catch(function (e) {
    hideLoading(); _submitting = false;
    toast('제출 중 오류가 발생했습니다. 다시 시도해 주세요.');
    console.error(e);
  });
}

/* v67: 서버가 돌려준 실패 이유를 사람이 읽을 수 있는 문장으로 — '제출에 실패했습니다'만 보이면
   무엇을 고쳐야 하는지 알 수 없어, 원인을 화면에 그대로 표시합니다. */
function submitErrorText(code) {
  var m = {
    already_done: '이미 저장된 계약서입니다',
    sign_required: '서명이 서버로 전달되지 않았습니다 — 서명 칸에서 다시 서명해 주세요',
    consent_required: '동의 체크가 서버로 전달되지 않았습니다 — 체크를 다시 확인해 주세요',
    pdf_invalid: '문서(PDF)가 서버로 제대로 전달되지 않았습니다 — 다시 시도해 주세요',
    not_found: '문서를 찾을 수 없습니다(목록에서 삭제되었을 수 있습니다)',
    template_missing: '문서 양식을 찾을 수 없습니다',
    unauthorized: '권한이 없습니다 — 다시 로그인해 주세요',
    server_error: '서버에서 처리하지 못했습니다 — 잠시 후 다시 시도해 주세요'
  };
  if (!code) return '제출에 실패했습니다. 다시 시도해 주세요';
  if (/^(HTTP|network)/i.test(code)) return '서버에 연결하지 못했습니다 — 잠시 후 다시 시도해 주세요 (' + String(code).slice(0, 40) + ')';
  return '제출에 실패했습니다: ' + (m[code] || code);
}

function showSubmitPartial(results) {      // 두 건 중 한 건만 저장된 경우
  var rows = results.map(function (x, i) {
    return '<div class="kv"><span class="k">' + (i + 1) + '단계 문서</span><span class="v">' +
      (x.ok ? '저장 완료' : '저장 실패' + (x.error ? ' (' + esc(x.error) + ')' : '')) + '</span></div>';
  }).join('');
  app.innerHTML = '';
  app.appendChild(el('<div>' +
    '<header class="top"><div class="tinfo"><div class="t1">' + esc(docTitle()) + '</div>' +
    '<div class="t2">' + esc(CT.name) + '</div></div></header>' +
    '<div class="wrap"><div class="card"><h2>일부 문서만 저장되었습니다</h2>' + rows +
    '<p class="muted small" style="margin:10px 0 0">저장에 실패한 문서가 있습니다. [다시 시도]를 누르면 남은 문서부터 이어서 진행합니다.</p>' +
    '<div style="margin-top:14px"><button class="btn" id="retry">다시 시도</button></div></div></div></div>'));
  $('#retry').addEventListener('click', function () { location.reload(); });
}

function showDone(results) {
  var duo = !!(results && results.length > 1);
  var when = (results && results.length ? results[results.length - 1].doneAt : '') || '';
  var rows = duo
    ? results.map(function (x, i) {
        return '<div class="kv"><span class="k">' + (i + 1) + '단계 문서</span><span class="v">서명 완료' +
          (x.doneAt ? ' · ' + esc(x.doneAt) : '') + '</span></div>';
      }).join('')
    : '';
  var title = docTitle();
  app.innerHTML = '';
  app.appendChild(el('<div>' +
    '<header class="top"><div class="tinfo"><div class="t1">' + esc(title) + '</div>' +
    '<div class="t2">' + esc(CT.name) + '</div></div></header>' +
    '<div class="wrap">' +
    '<div class="card" style="text-align:center;padding:28px 16px">' +
    '<div style="font-size:40px;line-height:1">✅</div>' +
    '<h2 style="margin-top:10px">서명이 완료되었습니다</h2>' +
    '<p class="muted" style="margin:6px 0 0">' + esc(when) + ' (KST)' + (duo ? ' · 2건 저장' : '') + '</p>' +
    '</div>' +
    '<div class="card"><h2>계약 내용</h2>' + rows +
    '<div class="kv"><span class="k">성명</span><span class="v">' + esc(CT.name) + '</span></div>' +
    '<div class="kv"><span class="k">' + periodLabel() + '</span><span class="v">' + esc(CT.start) + ' ~ ' + esc(CT.end) + '</span></div></div>' +
    '<div class="card"><h2>안내</h2><p class="muted small" style="margin:0">' +
    '서명하신 ' + (isCustom() ? (docTitle() + ' 문서는') : (isClose() ? '종료안내문은' : (isSanmo() ? '산모계약서는' : '계약서는'))) + ' ' + brandOf() + '에 자동 보관되었습니다. 따로 보내실 서류는 없습니다.<br>' +
    '문의: ' + brandOf() + ' 담당자</p></div></div></div>'));
}

/* ---------------- 최종 PDF: 원본 페이지(벡터) 복사 + 입력·체크·서명만 얹기 --------------
   · contract.pdf의 4쪽을 pdf-lib copyPages로 그대로 복사 → 본문 글자는 100% 벡터(원본과 동일)
   · 입력 글자는 칸 크기만큼만 작은 투명 PNG(1pt=4px)로, 체크는 벡터선, 서명은 서명 PNG로 얹음
   · 문서를 읽는 동안 4쪽 베이스 + 입력 글자까지 미리 만들어 두어 제출 클릭 후 대기가 거의 없음
   ------------------------------------------------------------------------------------ */
var _outDoc = null, _outJob = null, _submitting = false;

function textOverlayCanvas(f, v) {
  var k = OV;
  var cv = document.createElement('canvas');
  cv.width = Math.max(2, Math.round(f.w * k));
  cv.height = Math.max(2, Math.round(f.h * k));
  var ctx = cv.getContext('2d');
  var size = fitFont(v, f.w, f.h) * k;
  ctx.font = '500 ' + size.toFixed(2) + 'px ' + FONT;
  ctx.fillStyle = '#111';
  ctx.textBaseline = 'middle';
  var right = f.padr != null;
  var center = !right && !!f.ctr;
  ctx.textAlign = right ? 'right' : (center ? 'center' : 'left');
  var tx = right ? (f.w - f.padr) : (center ? f.w / 2 : f.w * 0.02);
  ctx.fillText(v, tx * k, f.h * 0.5 * k, f.w * 0.97 * k);   // 화면(.f.txt 세로 가운데)과 같은 기준
  return cv;
}
function prepareOut() {                      // 서명 전에 미리 만들어 두는 기본 문서
  if (_outDoc) return Promise.resolve(_outDoc);
  if (_outJob) return _outJob;
  _outJob = contractBytes().then(function (bytes) {
    return PDFLib.PDFDocument.load(bytes.slice(0));
  }).then(function (src) {
    return PDFLib.PDFDocument.create().then(function (out) {
      return out.copyPages(src, PAGES.map(function (p) { return p - 1; })).then(function (copied) {
        copied.forEach(function (p) { out.addPage(p); });
        var chain = Promise.resolve();
        copied.forEach(function (page, i) {
          FIELDS.filter(function (f) { return f.p === PAGES[i]; }).forEach(function (f) {
            if (f.t !== 'text') return;
            var v = valOf(f, CT);
            if (!v) return;
            var cv = textOverlayCanvas(f, v);
            chain = chain.then(function () {
              return out.embedPng(cv.toDataURL('image/png')).then(function (emb) {
                page.drawImage(emb, { x: f.x, y: PH - f.y - f.h, width: f.w, height: f.h });
              });
            });
          });
        });
        return chain.then(function () { _outDoc = out; _outJob = null; return out; });
      });
    });
  }).catch(function (e) { _outJob = null; throw e; });
  return _outJob;
}
function drawCheckVector(page, f) {
  var x = f.x + f.w * 0.02, y = f.y + f.h * 0.20, w = f.w * 0.56, h = f.h * 0.62;
  var lw = Math.max(1.4, w * 0.13);
  var color = PDFLib.rgb(15 / 255, 95 / 255, 168 / 255);
  var pts = [
    { x: x + w * 0.20, y: y + h * 0.50 },
    { x: x + w * 0.43, y: y + h * 0.75 },
    { x: x + w * 0.84, y: y + h * 0.24 }
  ];
  for (var i = 0; i < 2; i++) {
    page.drawLine({
      start: { x: pts[i].x, y: PH - pts[i].y },
      end: { x: pts[i + 1].x, y: PH - pts[i + 1].y },
      thickness: lw, color: color, lineCap: PDFLib.LineCapStyle.Round
    });
  }
}
function drawSignImage(page, img, f) {
  var pad = Math.min(f.w, f.h) * 0.02;
  var bw = f.w - pad * 2, bh = f.h - pad * 2;
  var ar = (img.width || 1) / (img.height || 1);
  var dw = bw, dh = bw / ar;
  if (dh > bh) { dh = bh; dw = bh * ar; }
  var dx = f.x + pad + (bw - dw) / 2;
  var dy = f.y + pad + (bh - dh) / 2;
  page.drawImage(img, { x: dx, y: PH - (dy + dh), width: dw, height: dh });
}
function drawGlyphCheck(page, f, rowY) {   // rowY = 네모 칸의 세로 중심
  var x = f.bx, y = rowY - f.bh / 2, w = f.bw, h = f.bh;
  var lw = Math.max(1.1, w * 0.16);
  var color = PDFLib.rgb(15 / 255, 95 / 255, 168 / 255);
  var pts = [
    { x: x + w * 0.14, y: y + h * 0.50 },
    { x: x + w * 0.42, y: y + h * 0.80 },
    { x: x + w * 0.88, y: y + h * 0.18 }
  ];
  for (var i = 0; i < 2; i++) {
    page.drawLine({
      start: { x: pts[i].x, y: PH - pts[i].y },
      end: { x: pts[i + 1].x, y: PH - pts[i + 1].y },
      thickness: lw, color: color, lineCap: PDFLib.LineCapStyle.Round
    });
  }
}
function wrapLines(ctx, text, maxW) {
  var out = [];
  String(text || '').split(/\n/).forEach(function (para) {
    var line = '', chars = Array.from(para);
    for (var i = 0; i < chars.length; i++) {
      var t = line + chars[i];
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = chars[i]; }
      else line = t;
    }
    out.push(line);
  });
  return out;
}
function areaOverlayCanvas(f, text) {
  var k = OV;
  var cv = document.createElement('canvas');
  cv.width = Math.max(2, Math.round(f.w * k));
  cv.height = Math.max(2, Math.round(f.h * k));
  var ctx = cv.getContext('2d');
  var size = 10.5 * k;
  ctx.font = '500 ' + size.toFixed(1) + 'px ' + FONT;
  ctx.fillStyle = '#111';
  ctx.textBaseline = 'top';
  var maxW = f.w * k * 0.93;
  var lines = wrapLines(ctx, text, maxW);
  var lh = size * 1.55;
  for (var i = 0; i < lines.length; i++) {
    if (f.h * k * 0.03 + i * lh > cv.height - size) break;
    ctx.fillText(lines[i], f.w * k * 0.035, f.h * k * 0.03 + i * lh, maxW);
  }
  return cv;
}
function drawOverlays(out, skipText, skipPageNo) {      // 한 문서(page 순서 = PAGES)에 입력·체크·서명을 얹기
  var pages = out.getPages();
  var chain = Promise.resolve();
  if (!skipText) {
    pages.forEach(function (page, i) {
      if (PAGES[i] === skipPageNo) return;
      FIELDS.filter(function (f) { return f.p === PAGES[i] && f.t === 'text'; }).forEach(function (f) {
        var v = valOf(f, CT);
        if (!v) return;
        var cv = textOverlayCanvas(f, v);
        chain = chain.then(function () {
          return out.embedPng(cv.toDataURL('image/png')).then(function (emb) {
            page.drawImage(emb, { x: f.x, y: PH - f.y - f.h, width: f.w, height: f.h });
          });
        });
      });
    });
  }
  return chain.then(function () {
    var uniq = [];
    Object.keys(S.signs).forEach(function (id) {
      var v = S.signs[id];
      if (v && uniq.indexOf(v) < 0) uniq.push(v);   // 같은 서명은 한 번만 심는다
    });
    var areas = FIELDS.filter(function (f) { return f.t === 'area' && S.texts[f.id]; });
    var areaCv = {};
    areas.forEach(function (f) { areaCv[f.id] = areaOverlayCanvas(f, S.texts[f.id]); });
    var jobs = uniq.map(function (src) { return out.embedPng(src); })
      .concat(areas.map(function (f) { return out.embedPng(areaCv[f.id].toDataURL('image/png')); }));
    return Promise.all(jobs).then(function (embs) {
      var embOf = {}, embArea = {};
      uniq.forEach(function (src, i) { embOf[src] = embs[i]; });
      areas.forEach(function (f, i) { embArea[f.id] = embs[uniq.length + i]; });
      pages.forEach(function (page, i) {
        if (PAGES[i] === skipPageNo) return;       // 공통 1쪽은 앞 문서에서 이미 작성됨
        FIELDS.filter(function (f) { return f.p === PAGES[i]; }).forEach(function (f) {
          if (f.t === 'check') { if (S.checks[f.id]) drawCheckVector(page, f); }
          else if (f.t === 'sign') { if (embOf[S.signs[f.id]]) drawSignImage(page, embOf[S.signs[f.id]], f); }
          else if (f.t === 'radio') { if (S.opts[f.id] != null) drawGlyphCheck(page, f, f.rows[S.opts[f.id]]); }
          else if (f.t === 'area') { if (embArea[f.id]) page.drawImage(embArea[f.id], { x: f.x, y: PH - f.y - f.h, width: f.w, height: f.h }); }
        });
      });
    });
  });
}
function buildFinalPdf() {
  if (isCustom()) return CustomDoc.buildPdf();   // 워드형 양식 — 화면 그대로 A4 PDF
  return prepareOut().then(function (out) {
    return drawOverlays(out, true, 0).then(function () { return out.saveAsBase64(); });
  }).catch(function (e) {
    _outDoc = null; _outJob = null;      // 실패하면 다음 시도에서 새로 만든다
    throw e;
  });
}
/* 두 지사 동시 발송 최적화
   · 공통 1쪽(개인정보 동의·서명)은 첫 문서 결과에서 그대로 복사 → 다시 그리지 않는다.
   · 서명 PNG도 문서당 1장만 embed해서 두 장에 동일 적용한다. */
function buildDocPages(prev) {
  return contractBytes().then(function (bytes) {
    return PDFLib.PDFDocument.load(bytes.slice(0));
  }).then(function (src) {
    return PDFLib.PDFDocument.create().then(function (out) {
      var chain = Promise.resolve();
      PAGES.forEach(function (p) {                 // pdf-lib: 대상문서.copyPages(원본문서, [쪽]) — 한 쪽씩
        chain = chain.then(function () {
          var ri = (prev && p === 1) ? prev.pages.indexOf(1) : -1;
          var from = ri >= 0 ? prev.doc : src;
          var idx = ri >= 0 ? ri : p - 1;
          return out.copyPages(from, [idx]).then(function (list) {
            if (list && list[0]) out.addPage(list[0]);
          });
        });
      });
      return chain.then(function () { return out; });
    });
  });
}
function buildSecondPdf(prev) {
  return buildDocPages(prev).then(function (out) {
    return drawOverlays(out, false, 1).then(function () { return out.saveAsBase64(); });
  });
}
function buildFirstDuoPdf() {          // 1단계: 문서 객체를 남겨 두 번째 PDF에서 1쪽을 재사용
  return prepareOut().then(function (out) {
    return drawOverlays(out, true, 0).then(function () { return out; });
  });
}

/* ---------------- 관리자 ---------------- */
var SID = '';
var _lastList = [];        // 현재 목록(상태 토글·삭제 후 다시 그릴 때 사용)
try { SID = sessionStorage.getItem(SIDKEY) || ''; } catch (e) {}
function isCloseType(c) { return !(c && c.templateId) && /종료/.test((c && c.type) || ''); }
/* 문서 이름 — 커스텀 양식은 템플릿 이름을 그대로 */
function docTypeLabel(c) {
  if (c && c.templateName) return c.templateName;
  if (isCloseType(c)) return '서비스 종료안내문';
  if (isSanmoType(c)) return '산모계약서';
  if (/세종/.test(String((c && c.type) || ''))) return '관리사님 계약서식';   // v47: 받는 분이 보는 이름에는 지사명을 넣지 않습니다
  return (c && c.type) || '관리사님 계약서식';
}
/* v75: 목록 종류 필터 — 실제 저장된 type·templateId·templateName 으로 종류를 가릅니다.
   · 커스텀 양식(templateId 있음)은 양식마다 따로, 나머지는 산모계약서/종료안내문/세종 계약서식/관리사 계약서식 */
function docKindOf(c) {
  c = c || {};
  if (c.templateId) return 'tpl:' + String(c.templateId);
  if (isCloseType(c)) return 'close';
  if (isSanmoType(c)) return 'sanmo';
  if (formOfType(c.type || '') === 'sejong' || String(c.branch || '') === '세종') return 'sejong';
  return 'contract';
}
function docKindLabel(c) {
  c = c || {};
  var k = docKindOf(c);
  if (k.indexOf('tpl:') === 0) return c.templateName || c.type || '내가 만든 양식';
  if (k === 'close') return '서비스 종료안내문';
  if (k === 'sanmo') return '산모계약서';
  if (k === 'sejong') return '관리사님 계약서식 (세종봄다움)';
  return '관리사님 계약서식';
}
function normSearch(s) {
  return String(s == null ? '' : s).toLowerCase().replace(/[\s\-().]/g, '');
}
function docSearchText(c) {
  c = c || {};
  return normSearch([(c.no ? 'No.' + c.no : ''), c.name, c.phone, c.type, c.templateName, c.branch, c.start, c.end, c.status].join(' '));
}
/* v34: 상태 3단계 — 대기 / 발송 / 완료 (예전 자료에 빈 값이면 대기로 봅니다) */
var FILTER = '대기';        // 관리자 목록 필터 탭: 대기 · 발송 · 완료 · 전체
var KIND_FILTER = 'all';   // v75: 목록 종류 필터(전체 종류=all · kind 값은 docKindOf)
var SEARCH_Q = '';         // v75: 목록 검색어(이름·연락처 등)
var PREVIEW = false;        // 미리보기 모드 — 수신자 화면을 읽기 전용으로 그림
var REPLY_SIG_PAINT = false; // 회신 확인 모드 — 저장된 서명을 서명란에 그림
var _realApp = null;        // 미리보기에서 잠시 바꾼 app 컨테이너를 되돌리기 위해
function stOf(c) {
  var s = String((c && c.status) || '');
  return (s === '완료' || s === '발송') ? s : '대기';
}
function chipClsOf(c) {
  var s = stOf(c);
  return s === '완료' ? 'done' : (s === '발송' ? 'sent' : 'wait');
}
function toggleLabel(c) { return stOf(c) === '발송' ? '대기로' : '발송으로'; }
/* 두 지사 동시 발송 건은 두 행이 함께 움직입니다 */
function tokensOf(c) { return (c && c._t2) ? [c.token, c._t2] : [c.token]; }

/* ---------------- 자동로그인 저장소 (이 기기) ---------------- */
function ls_() { try { return window.localStorage; } catch (e) { return null; } }
function encPin_(p) { try { return btoa(String(p)); } catch (e) { return ''; } }
function decPin_(v) { try { return atob(String(v)); } catch (e) { return ''; } }
function savedPin() {
  var l = ls_();
  try { return (l && l.getItem(TOKKEY)) || ''; } catch (e) { return ''; }
}
function savePin(t) {
  var l = ls_();
  try { if (l && t) l.setItem(TOKKEY, String(t)); } catch (e) {}
}
function clearSavedPin() {
  var l = ls_();
  try { if (l) l.removeItem(TOKKEY); } catch (e) {}
}
function clearSession() {
  SID = '';
  try { sessionStorage.removeItem(SIDKEY); } catch (e) {}
}
function saveRole(r) {
  ROLE = r || '';
  var l = ls_();
  try { if (l) { if (ROLE) l.setItem(ROLEKEY, ROLE); else l.removeItem(ROLEKEY); } } catch (e) {}
}
function loadRole() {
  var l = ls_();
  try { ROLE = (l && l.getItem(ROLEKEY)) || ''; } catch (e) { ROLE = ''; }
  return ROLE;
}
function clearLogin() { clearSession(); clearSavedPin(); saveRole(''); }   // [나가기] — 다시 들어가려면 비밀번호 입력

/* ---------------- 카톡 배너(클릭 카드) 공유 ----------------
   · JavaScript 키는 카카오 JS SDK용 공개 키입니다(등록한 도메인에서만 동작).
   · Admin 키·REST API 키·Client Secret은 이 파일에 넣지 않습니다. */
var KAKAO_JS_KEY = 'd9c778f46f68a0f4e86b5b5e88b5a859';
var KAKAO_IMG = 'https://inuricompany-sudo.github.io/gaonnuri-today/esign/og.png?v=2';   // v2: 배너 이미지에서 지사명 제거(카톡 캐시 방지용 쿼리)
var KAKAO_IMG_CLOSE = 'https://inuricompany-sudo.github.io/gaonnuri-today/esign/og_close.png';   // 종료안내문 전용 배너
var KAKAO_IMG_BOMDAUM = 'https://inuricompany-sudo.github.io/gaonnuri-today/esign/og_bomdaum.png?v=1';   // v80: 세종(봄다움) 문서 배너
function shareUrlOf(c) { return certLink(c); }
function recipientBase() {               // 관리자 페이지(admin.html)에서 만든 링크도 수신자용 주소로 나가게
  return location.origin + location.pathname.replace(/admin\.html$/i, '');
}
function duoLinkOf(a, b) {
  return recipientBase() + '?t=' + encodeURIComponent(a) + '&t2=' + encodeURIComponent(b);
}
function certLink(c) {                    // 두 지사 동시 발송이면 링크 1개(두 토큰)
  if (c && c._t2) return duoLinkOf(c.token, c._t2);
  return recipientBase() + '?t=' + encodeURIComponent((c && c.token) || '');
}
function branchLabelOf(c) {
  if (c && c._t2) return '계룡·논산';
  if (c && isBothBranch(c.branch)) return '계룡·논산';   // v54: 한 통으로 만든 계룡+논산 계약서
  if (c && isSanmoType(c)) return sanmoJisa(c);                 // v76: 산모계약서는 계룡/논산/세종 (옛 `공통`은 논산)
  if (c && ((c.prefill || {}).jisa === '세종')) return '세종';   // v47: 세종(봄다움) 문서
  return (c && c.branch) || '계룡';
}

/* ---------------- 문자로 보내기 (v29) ----------------
   · sms:{번호}?body={인코딩} 표준 형식 — 안드로이드·아이폰 기본 문자 앱이 바로 뜹니다.
   · 번호가 비어 있으면 번호 없이 열고, 문자 앱에서 받는 사람을 고르게 합니다. */
function smsNumber(c) { return String((c && c.phone) || '').replace(/[^0-9]/g, ''); }
function smsBodyOf(c) {
  var link = certLink(c);
  var who = (c && c.name) ? c.name + '님' : '안녕하세요';
  var period = (c && c.start && c.end) ? (c.start + ' ~ ' + c.end) : '';
  var tag = '[' + brandOf(c) + ']';        // v47: 세종(봄다움) 문서는 발신 이름도 봄다움
  if (isCloseType(c)) {
    return tag + '\n' + who + ', 안녕하세요.\n' +
      '서비스 종료안내문을 보내 드립니다.' + (period ? '\n이용기간: ' + period : '') + '\n\n' +
      '아래 링크에서 내용을 확인하시고 전자서명해 주시면 감사하겠습니다.\n' + link + '\n\n' +
      '링크는 본인만 사용하실 수 있도록 다른 분께 공유하지 말아 주세요.';
  }
  if (isSanmoType(c)) {
    return tag + '\n' + who + ', 안녕하세요.\n' +
      '산모계약서(이용계약서·본인부담 영수증 포함)를 보내 드립니다.' +
      (period ? '\n이용기간: ' + period : '') + '\n\n' +
      '아래 링크에서 내용을 확인하시고 전자서명해 주시면 감사하겠습니다.\n' + link + '\n\n' +
      '링크는 본인만 사용하실 수 있도록 다른 분께 공유하지 말아 주세요.';
  }
  return tag + '\n' + who + ', 안녕하세요.\n' +
    docTypeLabel(c) + ' 검토와 전자서명을 부탁드립니다.' +
    (period ? '\n계약기간: ' + period : '') + '\n\n' +
    '▶ 문서 확인·서명하기\n' + link + '\n\n' +
    '링크는 본인만 사용하실 수 있도록 다른 분께 공유하지 말아 주세요.';
}
function smsHrefOf(c) { return 'sms:' + smsNumber(c) + '?body=' + encodeURIComponent(smsBodyOf(c)); }
function smsAttrTitle(c) {
  return smsNumber(c) ? '' : ' title="연락처가 비어 있어 문자 앱에서 받는 사람을 직접 고르셔야 합니다"';
}
function bindSmsButtons(root, byToken, onSend) {
  root.querySelectorAll('[data-sms]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.stopPropagation();                                  // 목록 행 클릭(상세 열기)으로 번지지 않게
      var c = byToken && byToken[a.getAttribute('data-sms')];
      if (c && !smsNumber(c)) toast('연락처가 없습니다. 문자 앱에서 받는 사람을 골라 주세요.');
      if (c && onSend) onSend(c);                          // v34: 문자 앱을 열면 '발송'으로 표시
    });
  });
}
function kakaoInit() {
  try {
    if (!window.Kakao || !Kakao.init) return false;
    if (!Kakao.isInitialized()) Kakao.init(KAKAO_JS_KEY);
    return Kakao.isInitialized();
  } catch (e) { return false; }
}
function kakaoBannerPayload(c) {
  var link = certLink(c);
  var typeLabel = docTypeLabel(c);
  var who = c.name ? c.name + '님' : '수신자';      // 배너에는 지사명(계룡지사·논산지사)을 넣지 않는다
  return {
    objectType: 'feed',
    content: {
      title: '[' + brandOf(c) + '] 검토할 문서가 도착했습니다',
      description: '[' + typeLabel + '] ' +
        who + ', 문서를 확인하고 전자서명을 진행해 주세요.',
      imageUrl: isSejongDoc(c) ? KAKAO_IMG_BOMDAUM : (isCloseType(c) ? KAKAO_IMG_CLOSE : KAKAO_IMG),   // v80: 봄다움 문서는 봄다움 배너
      imageWidth: 1200,
      imageHeight: 630,
      link: { mobileWebUrl: link, webUrl: link }
    },
    buttons: [{ title: '문서 검토 및 작성', link: { mobileWebUrl: link, webUrl: link } }]
  };
}
function sendKakaoBanner(c) {
  if (!c || !c.token) { toast('보낼 문서를 찾지 못했습니다'); return false; }
  if (!kakaoInit()) { toast('카카오 공유를 준비하지 못했습니다. 새로고침 후 다시 시도해 주세요.'); return false; }
  try {
    Kakao.Share.sendDefault(kakaoBannerPayload(c));
    return true;
  } catch (e) {
    toast('카톡 공유를 열지 못했습니다: ' + ((e && (e.message || e)) || ''));
    return false;
  }
}
/* ── v58(2026-12-09, 예찬님 지시): [카톡] 버튼이 복사하는 안내문 = 실제로 보내는 그 문구 ──
   카톡은 배너(카드)만 보내면 본문이 비어 보이므로, 배너를 열기 전에 붙여넣을 안내문을 복사합니다.
   예찬님이 보내신 사진의 문구 그대로입니다(발신 태그·긴 주소·링크 주의 문구 없음 — 링크는 배너가 가집니다).
     {이름}님, 안녕하세요.
     서비스 종료안내문을 보내 드립니다.
     이용기간: 2026-11-16 ~ 2026-12-08

     아래 링크에서 내용을 확인하시고 전자서명해 주시면 감사하겠습니다.
   문서 종류가 다르면 그 문서에 맞는 문구로 바꿉니다(산모계약서·관리사 계약서·커스텀 양식). */
function guideTextFor(c) {
  var who = (c && c.name) ? c.name + '님' : '안녕하세요';
  var period = (c && c.start && c.end) ? (c.start + ' ~ ' + c.end) : '';
  var head;
  if (isCloseType(c)) {
    head = who + ', 안녕하세요.\n서비스 종료안내문을 보내 드립니다.' +
      (period ? '\n이용기간: ' + period : '');
  } else if (isSanmoType(c)) {
    head = who + ', 안녕하세요.\n산모계약서(이용계약서·본인부담 영수증 포함)를 보내 드립니다.' +
      (period ? '\n이용기간: ' + period : '');
  } else {
    head = who + ', 안녕하세요.\n' + docTypeLabel(c) + '를 보내 드립니다.' +
      (period ? '\n계약기간: ' + period : '');
  }
  return head + '\n\n아래 링크에서 내용을 확인하시고 전자서명해 주시면 감사하겠습니다.';
}
/* 카톡 복사: 안내문을 클립보드로 */
function copyKakaoText(c, then) {
  return copyText(guideTextFor(c)).then(function (ok) {
    toast(ok ? '안내문을 복사했습니다 · 카톡·문자에 붙여넣어 보내세요'
      : '복사에 실패했습니다. 잠시 후 다시 시도해 주세요.');
    if (ok && then) then();
    return ok;
  });
}
/* 안내문을 클릭한 그 순간(사용자 제스처) 안에서 동기로 복사 */
function copyGuideNow(c) { return copyTextNow(guideTextFor(c)); }
/* 카톡 보내기
   ─ v56(2026-12-08) 예찬님 "카톡 배너를 보낼 때 안내문도 함께 복사되게 해달라고 했던 게 전혀 작동하지 않아"
     예전 코드: 비동기 navigator.clipboard.writeText를 걸어 두고 **곧바로** Kakao.Share.sendDefault를 불렀습니다.
     모바일에서 카카오 SDK가 카카오톡 앱(또는 팝업)을 열면 이 페이지의 포커스를 잃는데, 그 순간
     비동기 클립보드 쓰기는 취소되고 뒤이은 execCommand 폴백도 포커스가 없어 실패했습니다.
     (복사도 안 되고, 복사 성공 뒤에 하던 '발송' 표시도 안 됐습니다)
     v56 고침: ① 클릭 안에서 동기 execCommand('copy')로 먼저 복사 → ② 발송 표시(시트 반영) → ③ 0.3초 뒤 카톡 배너.
   ─ v61(2026-12-10, 예찬님 지시): 그래도 "복사가 안 되고 배너만 먼저 간다"는 말씀이 이어져 구조를 바꿉니다.
     v60까지의 ③(0.32초 자동 Kakao.Share.sendDefault)을 **완전히 없앴습니다**. 모바일·인앱 웹뷰에서는
     그 사이 복사가 씹히거나, 안내문을 붙여넣기 전에 배너만 먼저 전송되는 사고가 났기 때문입니다.
     지금 순서:
       ① [카톡] 클릭(사용자 탭 제스처) 안에서 안내문을 동기 복사 (execCommand, 막히면 비동기 클립보드)
       ② 복사 성공·실패와 관계없이 **항상** 안내문 확인 시트를 띄웁니다(전문 표시·길게 눌러 복사 가능,
          복사 성공/실패 안내, [안내문 다시 복사]·[카톡 배너 보내기] 분리)
       ③ 배너는 사용자가 시트의 [카톡 배너 보내기]를 직접 눌렀을 때만 보냅니다. */
function sendKakaoWithGuide(c, onDone) {
  if (!c || !c.token) { toast('보낼 문서를 찾지 못했습니다'); return false; }
  var text = guideTextFor(c);
  var marked = false;
  function markOnce() {                                    // 발송 표시는 한 번만
    if (marked) return;
    marked = true;
    if (onDone) { try { onDone(); } catch (e) {} }         // 카톡으로 넘어가기 전에 발송 표시
  }
  var copied = false;
  try { copied = copyTextNow(text); } catch (e) { copied = false; }
  if (copied) markOnce();
  var sheet = openGuideSheet(c, text, markOnce, copied);
  if (!copied && sheet && sheet.setCopyState) {
    // 동기 복사가 막힌 브라우저(iOS Safari·인앱 웹뷰)만 비동기 클립보드로 한 번 더 시도
    copyText(text).then(function (ok) {
      if (ok) markOnce();
      if (sheet.setCopyState) sheet.setCopyState(!!ok);
    }).catch(function () {});
  }
  return true;
}
/* 안내문 확인 시트 — 복사 성공/실패 안내 + 안내문 전문 + [안내문 다시 복사] / [카톡 배너 보내기]
   · 시트를 닫기 전에는 카톡 공유창이 열리지 않습니다(자동 호출 없음).
   · 복사가 실패해도 여기서 안내문을 길게 눌러 직접 복사할 수 있습니다. */
function openGuideSheet(c, text, onDone, copied) {
  var OK_LINE = '안내문을 복사했어요. 카톡방에 먼저 붙여넣어 보내신 뒤, 아래 <b>[카톡 배너 보내기]</b>를 눌러 주세요.';
  var FAIL_LINE = '자동 복사가 막혀 있어요. 아래 안내문을 길게 눌러 복사한 뒤 <b>[카톡 배너 보내기]</b>를 눌러 주세요.';
  var sh = el('<div class="sheet" style="z-index:80"><div class="panel" style="max-height:92vh;overflow:auto">' +
    '<h3>안내문 복사 · 카톡 배너</h3>' +
    '<div class="muted small" style="line-height:1.5;margin-bottom:8px">카톡에는 <b>배너(카드)</b>만 가므로, 안내문을 먼저 붙여넣어 보낸 뒤 배너를 보내 주세요.</div>' +
    '<div id="g_state" style="font-size:13px;line-height:1.55;padding:10px 12px;border-radius:10px;margin-bottom:10px"></div>' +
    '<textarea id="g_txt" readonly style="width:100%;box-sizing:border-box;height:190px;font-size:13px;line-height:1.5;padding:10px;' +
    'border:1px solid var(--line);border-radius:10px;background:#fafbfc;-webkit-user-select:text;user-select:text"></textarea>' +
    '<div class="copybtns wrapbtns" style="margin-top:10px">' +
    '<button class="btn" id="g_copy">안내문 다시 복사</button>' +
    '<button class="btn kakao" id="g_kakao">카톡 배너 보내기</button>' +
    '<button class="btn gray" id="g_close">닫기</button></div>' +
    '</div></div>');
  document.body.appendChild(sh);
  var ta = sh.querySelector('#g_txt');
  var stateEl = sh.querySelector('#g_state');
  var copyOk = !!copied;
  ta.value = text;
  function setCopyState(ok) {
    copyOk = !!ok;
    if (copyOk) {
      stateEl.style.background = '#eefaf1'; stateEl.style.border = '1px solid #bfe8cb'; stateEl.style.color = '#12693a';
      stateEl.innerHTML = '✓ ' + OK_LINE;
    } else {
      stateEl.style.background = '#fff7e6'; stateEl.style.border = '1px solid #f3ddae'; stateEl.style.color = '#7a5200';
      stateEl.innerHTML = '! ' + FAIL_LINE;
    }
  }
  setCopyState(copied);
  setTimeout(function () { try { ta.focus({ preventScroll: true }); ta.select(); } catch (e) { try { ta.select(); } catch (e2) {} } }, 80);
  sh.querySelector('#g_copy').addEventListener('click', function () {
    if (copyTextNow(text)) { setCopyState(true); if (onDone) { try { onDone(); } catch (e) {} } toast('안내문을 복사했어요 · 카톡방에 붙여넣어 주세요'); return; }
    copyText(text).then(function (ok) {
      setCopyState(!!ok);
      toast(ok ? '안내문을 복사했어요 · 카톡방에 붙여넣어 주세요' : '길게 눌러 [복사]를 눌러 주세요');
    }).catch(function () {});
    try { ta.focus(); ta.select(); } catch (e) {}
  });
  sh.querySelector('#g_kakao').addEventListener('click', function () {
    if (!copyOk && copyTextNow(text)) setCopyState(true);     // 아직 복사 전이면 이 클릭 안에서 한 번 더 시도
    if (onDone) { try { onDone(); } catch (e) {} }
    if (sendKakaoBanner(c)) {
      stateEl.style.background = '#eef3ff'; stateEl.style.border = '1px solid #c8d8fb'; stateEl.style.color = '#1c3f8f';
      stateEl.innerHTML = '카톡 배너를 열었어요. 카톡방에서 안내문을 붙여넣은 뒤 배너를 보내 주세요.' +
        (copyOk ? '' : ' 안내문이 복사되지 않았다면 <b>[안내문 다시 복사]</b>를 먼저 눌러 주세요.');
    }
  });
  sh.querySelector('#g_close').addEventListener('click', function () { sh.remove(); });
  return { root: sh, setCopyState: setCopyState };
}
/* ---------------- v86 (2026-12-31, 이예찬 님 지시 #88383): 오늘현황 하단탭 내장(?embed=1) · 무재로그인 ----------------
   · 오늘현황(같은 출처) 안의 iframe 으로 열릴 때만 EMBED=true.
   · 부모(오늘현황)가 이미 입력받은 비밀번호를 postMessage(같은 출처·부모 창만)로 넘겨주면
     이 앱이 자기 서버(login)로 직접 검증해 자기 토큰(SID)을 받습니다. (코드에 비밀번호 없음 · 서버 판정)
   · 부모가 준 권한(role)과 지금 세션의 권한이 어긋나면 세션을 버리고 다시 로그인합니다.
   · v87: 부모 role viewer_hold(보기+지급보류)는 general 로 매핑합니다(ESIGN_API v26 이 그 비밀번호를 general 로 판정). */
var EMBED = false, EMBED_WANT = '', EMBED_PIN = '', EMBED_WAITING = false, EMBED_LOGIN_BUSY = false, EMBED_AUTH_GOT = false, EMBED_TIMER = null, EMBED_BLOCK = false;
function embedOn_() { return /[?&]embed=1(&|$)/.test(location.search); }
function embedWait_() {
  EMBED_WAITING = true;
  app.innerHTML = '';
  app.appendChild(el('<div class="wrap"><div class="card" style="padding:26px 16px;text-align:center">' +
    '<div class="spin" style="margin:0 auto"></div>' +
    '<div class="muted small" style="margin-top:12px">오늘현황 로그인으로 연결하고 있습니다…</div></div></div>'));
  try { if (window.parent !== window) window.parent.postMessage({ type: 'gn-embed-auth-request', app: 'esign' }, window.location.origin); } catch (e) {}
  clearTimeout(EMBED_TIMER);
  EMBED_TIMER = setTimeout(function () {
    if (EMBED_WAITING && !SID && !EMBED_LOGIN_BUSY) { EMBED_WAITING = false; showPass(''); }
  }, 6000);
}
function embedLogin_(pin) {
  if (EMBED_LOGIN_BUSY || SID) return;
  EMBED_LOGIN_BUSY = true;
  api({ action: 'login', pin: pin }).then(function (r) {
    EMBED_LOGIN_BUSY = false;
    if (!r || !r.ok) { EMBED_WAITING = false; showPass(''); return; }
    EMBED_WAITING = false; clearTimeout(EMBED_TIMER);
    SID = r.token || r.sid; saveRole(r.role || '');
    try { sessionStorage.setItem(SIDKEY, SID); } catch (e) {}
    try {
      /* v87: 급여명세 people 비밀번호 로그인은 관리자일 때만 시도합니다(그 API 는 admin 만 받고, 오입력은 전역 횟수에 쌓임) */
      if (r.role === 'admin' && window.EsignPpl && window.EsignPpl.login) {
        var _pr = window.EsignPpl.login(pin);
        if (_pr && _pr.then) _pr.then(function (rr) { if (!rr || !rr.ok) { try { if (window.EsignPpl.warm) window.EsignPpl.warm(); } catch (e0) {} } }).catch(function () {});
      } else if (window.EsignPpl && window.EsignPpl.warm) window.EsignPpl.warm();
    } catch (e1) {}
    if (r.list) return renderDash(r.list);
    return api({ action: 'list', sid: SID }).then(function (l) {
      if (l && l.ok) { if (l.role) saveRole(l.role); return renderDash(l.list); }
      showPass('');
    });
  }).catch(function () { EMBED_LOGIN_BUSY = false; EMBED_WAITING = false; showPass(''); });
}
function embedRoleMismatch_(role) { return EMBED && EMBED_WANT && role && role !== EMBED_WANT; }
function embedResetForRole_() {
  clearLogin();                        // 저장 토큰·세션 정리 — 부모 앱 권한과 다른 세션은 쓰지 않습니다
  if (EMBED_PIN) { embedLogin_(EMBED_PIN); return true; }
  showPass(''); return true;
}
function embedApplyAuth_(d) {
  if (EMBED_BLOCK) return;              // 내장 안에서 [나가기]를 누른 뒤에는 다시 자동 로그인하지 않습니다(새로 열면 다시)
  EMBED_AUTH_GOT = true;
  EMBED_WANT = d.role === 'admin' ? 'admin' : ((d.role === 'viewer' || d.role === 'viewer_hold') ? 'general' : '');
  EMBED_PIN = String(d.pin || '');
  if (SID) {
    var cur = loadRole();
    if (EMBED_WANT && cur && cur !== EMBED_WANT) { clearLogin(); if (EMBED_PIN) embedLogin_(EMBED_PIN); else showPass(''); }
    return;                            // 이미 같은 권한의 세션이 있으면 그대로
  }
  if (!EMBED_PIN) { EMBED_WAITING = false; showPass(''); return; }
  embedLogin_(EMBED_PIN);
}
function embedSetup_() {
  if (!embedOn_()) return;
  EMBED = true;
  try { document.documentElement.classList.add('embed'); document.body.classList.add('embed'); } catch (e) {}
  window.addEventListener('message', function (ev) {
    if (ev.origin !== window.location.origin) return;                 // 같은 출처만
    if (window.parent === window || ev.source !== window.parent) return;   // 부모 창만
    var d = ev.data;
    if (!d || typeof d !== 'object' || d.type !== 'gn-embed-auth') return;
    embedApplyAuth_(d);
  });
  try { if (window.parent !== window) window.parent.postMessage({ type: 'gn-embed-auth-request', app: 'esign' }, window.location.origin); } catch (e) {}
}
function showAdmin() {
  kakaoInit();
  loadRole();
  if (SID) {
    api({ action: 'list', sid: SID }).then(function (r) {
      if (r && r.ok) {
        if (r.role) saveRole(r.role);
        if (embedRoleMismatch_(r.role || ROLE) && embedResetForRole_()) return;   // v86: 부모 권한과 다르면 다시 로그인
        EMBED_WAITING = false; clearTimeout(EMBED_TIMER);
        /* v68: 새로고침·재진입(이미 로그인된 세션)에서도 자료(people)를 자동으로 연결해 둡니다 */
        try { if (window.EsignPpl && window.EsignPpl.warm) window.EsignPpl.warm(); } catch (e) {}
        return renderDash(r.list);
      }
      clearSession();          // 세션만 만료된 경우 — 저장된 비밀번호로 조용히 다시 들어갑니다
      autoLogin();
    }).catch(function () { if (EMBED) embedWait_(); else showPass(''); });
    return;
  }
  autoLogin();
}
/* 저장된 비밀번호가 있으면 잠금 화면 없이 바로 관리자 화면 (오늘현황 앱과 같은 자동로그인) */
function autoLogin() {
  var tok = savedPin();
  if (!tok) { if (EMBED) { embedWait_(); return; } showPass(''); return; }   // v86: 내장이면 오늘현황 로그인으로 조용히 연결
  showPass('', true);
  api({ action: 'list', sid: tok }).then(function (r) {
    if (r && r.ok) {
      SID = tok; saveRole(r.role || '');
      if (embedRoleMismatch_(r.role || ROLE) && embedResetForRole_()) return;   // v86
      EMBED_WAITING = false; clearTimeout(EMBED_TIMER);
      try { sessionStorage.setItem(SIDKEY, SID); } catch (e) {}
      try { if (window.EsignPpl && window.EsignPpl.warm) window.EsignPpl.warm(); } catch (e) {}
      return renderDash(r.list);
    }
    clearSavedPin();
    if (EMBED) { embedWait_(); return; }
    showPass('자동로그인이 만료되었습니다. 비밀번호를 다시 입력해 주세요.');
  }).catch(function () { if (EMBED) embedWait_(); else showPass('네트워크 오류 — 비밀번호를 입력해 주세요.'); });
}
/* 비밀번호 입력 화면 (최대 12자 · 영문·숫자·특수문자) */
function showPass(msg0, opening) {
  app.innerHTML = '';
  app.appendChild(el('<header class="top"><div class="tinfo"><div class="t1">가온누리 전자계약 · 관리자</div>' +
    '<div class="t2">' + (opening ? '관리자 화면으로 들어가는 중입니다' : '비밀번호를 입력해 주세요') + '</div></div></header>'));
  if (opening) {
    app.appendChild(el('<div class="wrap"><div class="card" style="padding:26px 16px;text-align:center">' +
      '<div class="spin" style="margin:0 auto"></div>' +
      '<div class="muted small" style="margin-top:12px">이 기기에서 자동으로 로그인하고 있습니다…</div></div></div>'));
    return;
  }
  var wrap = el('<div class="wrap"><div class="card" style="padding:20px 16px">' +
    '<input id="pw" type="password" maxlength="12" autocomplete="current-password" inputmode="text" ' +
    'placeholder="비밀번호" style="width:100%;box-sizing:border-box;height:46px;padding:0 12px;font-size:16px;' +
    'border:1px solid var(--line);border-radius:10px;letter-spacing:1px">' +
    '<button class="btn" id="pwok" style="width:100%;margin-top:10px">확인</button>' +
    '<div class="muted small" id="pinmsg" style="text-align:center;margin-top:12px;min-height:18px"></div>' +
    '<div class="muted small" id="pinremember" style="text-align:center;margin-top:2px;color:#8b939b;line-height:1.5">' +
    '이 기기에서는 다음부터 비밀번호 입력 없이 열립니다 · [나가기]로 해제</div>' +
    '</div></div>');
  app.appendChild(wrap);
  var inp = wrap.querySelector('#pw'), busy = false;
  function msg(t) { $('#pinmsg').textContent = t; }
  if (msg0) msg(msg0);
  setTimeout(function () { try { inp.focus(); } catch (e) { } }, 60);
  function submitPw() {
    if (busy) return;
    var pw = inp.value;
    if (!pw) { msg('비밀번호를 입력해 주세요'); return; }
    if (pw.length > 12) pw = pw.slice(0, 12);
    busy = true; msg('확인 중…');
    api({ action: 'login', pin: pw }).then(function (r) {
      busy = false;
      if (r && r.ok) {
        SID = r.token || r.sid; saveRole(r.role || '');
        try { sessionStorage.setItem(SIDKEY, SID); } catch (e) {}
        savePin(r.token || '');            // 자동로그인용 30일 토큰 저장 (나가기 때 지움)
        /* v64: 로그인하면 작성 화면의 이름 자료(people)를 자동으로 연결해 둡니다 — 따로 [연결] 없이 자동완성
           (급여명세서 관리자 비밀번호가 전자서명 관리자 비밀번호와 같아, 방금 넣은 비밀번호로 조용히 연결합니다) */
        try {
          /* v87: 급여명세 people 비밀번호 로그인은 관리자일 때만(일반·viewer_hold 는 esign 토큰 warm 만) */
          if (r.role === 'admin' && window.EsignPpl && window.EsignPpl.login) {
            var _pr = window.EsignPpl.login(pw);
            /* v68: 급여명세서 비밀번호가 달라 로그인 연결이 안 되면, 방금 받은 esign 토큰(SID)으로 대신 연결합니다 */
            if (_pr && _pr.then) _pr.then(function (rr) { if (!rr || !rr.ok) { try { if (window.EsignPpl.warm) window.EsignPpl.warm(); } catch (e) {} } }).catch(function () {});
          } else if (window.EsignPpl && window.EsignPpl.warm) window.EsignPpl.warm();
        } catch (e) {}
        if (r.list) return renderDash(r.list);
        return api({ action: 'list', sid: SID }).then(function (l) {
          if (l && l.ok) { if (l.role) saveRole(l.role); return renderDash(l.list); }
          msg('목록을 불러오지 못했습니다. 다시 시도해 주세요.');
        });
      }
      inp.value = '';
      if (r && r.error === 'locked') msg('5회 오입력으로 10분간 잠겼습니다');
      else if (r && r.error === 'bad_pin') msg('비밀번호가 맞지 않습니다 (남은 횟수 ' + r.left + ')');
      else msg('확인할 수 없습니다');
    }).catch(function () { busy = false; msg('네트워크 오류'); });
  }
  wrap.querySelector('#pwok').addEventListener('click', submitPw);
  inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') submitPw(); });
}
/* ---------------- v34: 상태 토글 · 삭제 · 미리보기 ---------------- */
/* 같은 목록 안에 두 지사 행이 따로 들어오므로 token으로도 맞춰 둡니다 */
function setStatusLocal(tokens, st) {
  _lastList.forEach(function (x) { if (tokens.indexOf(x.token) >= 0) x.status = st; });
}
function toggleStatus(c) {
  if (!c) return;
  var target = stOf(c) === '발송' ? '대기' : '발송';
  var tokens = tokensOf(c);
  Promise.all(tokens.map(function (t) {
    return api({ action: 'setstatus', sid: SID, token: t, status: target });
  })).then(function (rs) {
    var bad = rs.filter(function (r) { return !r || !r.ok; })[0];
    if (bad) {
      toast(bad.error === 'already_done' ? '완료된 문서는 상태를 바꿀 수 없습니다' : '상태를 바꾸지 못했습니다');
      refreshList();
      return;
    }
    tokens.forEach(function (t) { setStatusLocal(tokens, target); });
    c.status = target;
    toast(target === '발송' ? '발송으로 표시했습니다' : '대기로 되돌렸습니다');
    renderDash(_lastList);
  }).catch(function () { toast('네트워크 오류'); });
}
/* 문자·카톡 버튼을 눌렀을 때 대기 → 발송 (잘못됐으면 [대기로]로 되돌립니다) */
function markSent(c, onDone, msg, noRender) {
  if (!c || stOf(c) !== '대기') { if (onDone) onDone(); return; }
  var tokens = tokensOf(c);
  Promise.all(tokens.map(function (t) {
    return api({ action: 'setstatus', sid: SID, token: t, status: '발송' }).catch(function () { return { ok: false }; });
  })).then(function (rs) {
    if (!rs || !rs.length || !rs[0] || !rs[0].ok) { if (onDone) onDone(); return; }
    c.status = '발송';
    setStatusLocal(tokens, '발송');
    toast(msg || '발송으로 표시했습니다 · 보내지 않았다면 [대기로]를 누르세요');
    if (onDone) onDone();
    if (!PREVIEW && !noRender) renderDash(_lastList);
  });
}
function deleteContract(c, onDone) {
  if (!c) return;
  var tokens = tokensOf(c);
  var msg = '목록에서 삭제할까요?\n\n' + (c.name || '') + ' · ' + (c.type || '') + ' · ' + stOf(c);
  if (tokens.length > 1) msg += '\n(계룡·논산 두 건이 함께 삭제됩니다)';
  if (stOf(c) === '완료') msg += '\n\n완료된 문서입니다. 드라이브의 서명본 PDF 파일은 지우지 않고 그대로 남습니다.';
  msg += '\n\n삭제한 기록은 되돌릴 수 없습니다.';
  if (!confirm(msg)) return;
  Promise.all(tokens.map(function (t) {
    return api({ action: 'del', sid: SID, token: t }).catch(function () { return { ok: false }; });
  })).then(function (rs) {
    var okAll = rs.every(function (r) { return r && r.ok; });
    _lastList = _lastList.filter(function (x) { return tokens.indexOf(x.token) < 0; });
    toast(okAll ? '삭제했습니다' : '일부만 삭제됐습니다 — 새로고침해 주세요');
    renderDash(_lastList);
    if (onDone) onDone(okAll);
  }).catch(function () { toast('네트워크 오류'); });
}

/* 보내기 전 미리보기(preview) / 서명 후 회신 미리보기(reply)
   — 수신자가 실제로 보게 될 문서 화면을 읽기 전용으로 그대로 보여 줍니다.
   · preview: 아직 서명 전 — 발송인이 미리 채운 값만 보입니다(미리보기·회신 미리보기만 가능한 권한도 사용 가능)
   · reply  : 완료된 문서 — 수신자가 체크·입력·서명한 내용이 그대로 보입니다 */
/* v60: 미리보기는 한 번에 하나만 띄웁니다.
   · [미리보기]를 두 번 누르면 시트가 두 겹으로 쌓이는데, 안쪽 화면이 같은 id(#pages·#docwrap·#load)를
     여러 개 만들기 때문에 내용이 뒤(먼저 열린) 시트에 그려지고 맨 앞 시트는 비어 보였습니다.
     [닫기]도 document.getElementById가 첫 번째 시트를 잡아 엉뚱한 쪽을 지웠습니다.
   · 그래서 (1) 여는 중·열려 있으면 두 번째 요청을 무시하고, (2) 그리는 화면 조회는 현재 컨테이너
     안에서만 하도록 바꿨습니다. */
var _pvHost = null, _pvBusy = false;
function openReadonly(token, mode, autoPrint) {
  if (_pvHost && !_pvHost.parentNode) _pvHost = null;   // 이미 닫힌 시트가 남아 있으면 풀기
  if (_pvBusy || _pvHost) return;          // 이미 미리보기를 여는 중이거나 열려 있음
  _pvBusy = true;
  var reply = mode === 'reply';
  api({ action: 'detail', sid: SID, token: token }).then(function (r) {
    _pvBusy = false;
    if (!r.ok) { toast('불러오지 못했습니다'); return; }
    var c = r.item;
    if (reply && stOf(c) !== '완료') { toast('아직 서명 완료되지 않은 문서입니다'); return; }
    var host = el('<div class="sheet pvsheet" id="pvsheet"><div class="panel pvpanel">' +
      '<div class="pvhead"><div style="flex:1;min-width:0">' +
      '<div class="pvtitle">' + (reply ? '회신 확인 · 수신자 작성 내용' : '미리보기 · 수신자 화면') + '</div>' +
      '<div class="muted small" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
      esc(c.name) + ' · ' + esc(c.type || '') + (reply ? ' · 서명 완료 ' + esc(c.done || '') : ' · 서명 전 확인용') + '</div></div>' +
      '<button class="btn gray pvclose" id="pvprint">인쇄</button>' +
      (reply ? '<button class="btn pvclose" id="pvpdf" style="background:#0f5fa8;color:#fff;white-space:nowrap">PDF 저장</button>' : '') +
      '<button class="btn gray pvclose" id="pvclose">닫기</button></div>' +
      '<div class="pvbody" id="pvbody"></div></div></div>');
    document.body.appendChild(host);
    _pvHost = host;
    host.querySelector('#pvclose').addEventListener('click', closePreview);
    /* v76: 이 화면(수신자가 보는 그대로)을 그대로 인쇄 */
    host.querySelector('#pvprint').addEventListener('click', function () { waitPagesThenPrint(host); });
    /* v82: 회신 확인 화면에서 최종 PDF를 바로 파일로 저장 */
    var pvpdf = host.querySelector('#pvpdf');
    if (pvpdf) pvpdf.addEventListener('click', function () { saveFinalPdf(c, token, pvpdf, 'PDF 저장'); });

    _realApp = app;
    PREVIEW = true;
    app = host.querySelector('#pvbody');
    DUO = null; SIG_ONE = ''; STEP = 1; STEPN = 1; _stepA = null;
    S = {
      checks: c.checks || {}, signs: reply ? (c.signs || {}) : {},
      opts: c.opts || {}, texts: c.texts || {}, filledFirst: false
    };
    CONSENT_OK = true; CONSENT_AT = '';
    REPLY_SIG_PAINT = reply;
    applyDoc({ ct: c, co: {} });
    buildRecipientUi();
    setTimeout(function () {
      layoutDoc();
      var b = $('#pvbody .bottombar'); if (b) b.remove();
      if (autoPrint) waitPagesThenPrint(host);   // v76: 상세 화면 [인쇄] — 다 그린 뒤 바로 인쇄창
    }, 90);
  }).catch(function () { _pvBusy = false; toast('네트워크 오류'); });
}
function closePreview() {
  PREVIEW = false;
  REPLY_SIG_PAINT = false;
  _pvBusy = false;
  var host = _pvHost; if (host && host.parentNode) host.remove();
  _pvHost = null;
  // 예전에 겹쳐 열린 껍데기가 남아 있으면 함께 정리합니다(계약서 미리보기 시트만).
  document.querySelectorAll('.pvsheet').forEach(function (n) {
    if (n.id === 'pvsheet' || n.querySelector('#pvbody')) n.remove();
  });
  var back = _realApp;
  if (!back || !back.parentNode) back = document.getElementById('app');
  app = back || document.getElementById('app');
  _realApp = null;
  CT = null; CO = null;
  renderDash(_lastList);
}
function renderDash(list) {
  _lastList = list || [];
  window.SANMO_BRANCH_PDF = '';        // v76: 목록으로 돌아오면 작성 화면의 지사 서식 지정을 지웁니다
  kakaoInit();
  pairDuoRows(list);
  app.innerHTML = '';
  var head = el('<div class="adminbar"><div class="t1">전자계약 관리</div>' +
    (isAdmin() ? '<button class="linkbtn" id="tplBtn">📝 양식</button>' : '') +
    '<button class="linkbtn" id="newBtn">+ 새 계약</button>' +
    '<button class="linkbtn" id="logout">나가기</button></div>');
  app.appendChild(head);
  var wrap = el('<div id="adminbody"></div>');
  app.appendChild(wrap);
  head.querySelector('#logout').addEventListener('click', function () {
    clearLogin(); if (EMBED) EMBED_BLOCK = true; showPass('');          // 저장된 자동로그인도 함께 해제 (v86: 내장에서는 이 화면 동안 자동 재로그인 안 함)
  });
  var tb = head.querySelector('#tplBtn');
  if (tb) tb.addEventListener('click', function () { if (window.EsignEditor) EsignEditor.openList(); });
  var nb = head.querySelector('#newBtn');
  if (nb) nb.addEventListener('click', function () { renderCreate(); });
  var nWait = 0, nSent = 0, nDone = 0;
  list.forEach(function (c) {
    var s = stOf(c);
    if (s === '완료') nDone++; else if (s === '발송') nSent++; else nWait++;
  });
  var tabs = [['대기', nWait], ['발송', nSent], ['완료', nDone], ['전체', list.length]];
  if (FILTER !== '발송' && FILTER !== '완료' && FILTER !== '전체') FILTER = '대기';
  var inTab = FILTER === '전체' ? list : list.filter(function (c) { return stOf(c) === FILTER; });
  /* v75: 종류 셀렉터·검색 필터 — 목록에 실제로 있는 종류만 한 번씩 모아 보여 줍니다 */
  var kinds = [], kindSeen = {};
  list.forEach(function (c) {
    var k = docKindOf(c);
    if (!kindSeen[k]) { kindSeen[k] = 1; kinds.push({ k: k, label: docKindLabel(c) }); }
  });
  var kindRank = { contract: 0, sejong: 1, sanmo: 2, close: 3 };
  kinds.sort(function (a, b) {
    var ra = kindRank[a.k] == null ? 9 : kindRank[a.k], rb = kindRank[b.k] == null ? 9 : kindRank[b.k];
    return ra - rb;
  });
  if (KIND_FILTER !== 'all' && !kindSeen[KIND_FILTER]) KIND_FILTER = 'all';
  var qn = normSearch(SEARCH_Q);
  function matchDoc(c) {
    if (KIND_FILTER !== 'all' && docKindOf(c) !== KIND_FILTER) return false;
    if (qn && docSearchText(c).indexOf(qn) < 0) return false;
    return true;
  }
  var shown = inTab.filter(matchDoc);
  function emptyMsgText(hasFilter) {
    if (!list.length) return '아직 만든 계약이 없습니다. [+ 새 계약]으로 링크를 만들어 주세요.';
    if (hasFilter) return '조건에 맞는 문서가 없습니다.';
    return FILTER + ' 상태의 문서가 없습니다.';
  }
  var kindOpts = '<option value="all">전체 종류</option>' + kinds.map(function (x) {
    return '<option value="' + esc(x.k) + '"' + (x.k === KIND_FILTER ? ' selected' : '') + '>' + esc(x.label) + '</option>';
  }).join('');
  var html = '<div class="wrap" style="padding-bottom:30px">' +
    '<div class="ftabs">' + tabs.map(function (t) {
      return '<button class="ftab' + (t[0] === FILTER ? ' on' : '') + '" data-f="' + t[0] + '">' +
        t[0] + ' <b>' + t[1] + '</b></button>';
    }).join('') + '</div>' +
    '<div class="listfilters">' +
      '<select id="kindFilter" aria-label="계약서 종류">' + kindOpts + '</select>' +
      '<div class="qbox"><input id="qFilter" type="search" inputmode="search" autocomplete="off" ' +
        'placeholder="이름·연락처 검색" aria-label="이름, 연락처 검색" value="' + esc(SEARCH_Q) + '"></div>' +
    '</div>' +
    '<div id="docEmpty" class="card"' + (shown.length ? ' style="display:none"' : '') + '>' +
      '<div class="muted" id="docEmptyMsg">' + esc(emptyMsgText(KIND_FILTER !== 'all' || qn)) + '</div></div>';
  var byToken = {};
  list.forEach(function (c) { byToken[c.token] = c; });
  if (list.length) {
    html += '<div id="docList" style="background:#fff;border:1px solid var(--line);border-radius:14px;overflow:hidden' +
      (shown.length ? '' : ';display:none') + '">';
    inTab.forEach(function (c) {
      var st = stOf(c);
      html += '<div class="list-row" data-kind="' + esc(docKindOf(c)) + '" data-q="' + esc(docSearchText(c)) + '"' +
        (matchDoc(c) ? '' : ' style="display:none"') + '>' +
        '<div class="list-item" data-token="' + esc(c.token) + '">' +
        '<div style="flex:1;min-width:0"><div class="n">' + (c.no ? '<span class="chip no" title="산모 번호">No.' + esc(c.no) + '</span> ' : '') + esc(c.name || '(이름 없음)') +
        (c.templateId ? ' <span class="chip br">' + esc(docTypeLabel(c)) + '</span>'
          : isCloseType(c) ? ' <span class="chip close">종료안내문</span>'
          : ' <span class="chip br">' + esc(branchLabelOf(c)) + '</span>' + (c._t2 ? ' <span class="chip duo">계룡+논산</span>' : '')) + '</div>' +
        '<div class="s">' + esc(c.start || '') + ' ~ ' + esc(c.end || '') + '</div></div>' +
        '<div class="r"><span class="chip ' + chipClsOf(c) + '">' + st + '</span>' +
        '<div class="s">' + esc((st === '완료' ? c.done : c.created) || '').slice(5, 16) + '</div></div></div>' +
        '<div class="li-acts">' +
        '<button class="btn gray sm" data-prev="' + esc(c.token) + '">미리보기</button>' +
        (st === '완료' ? '<button class="btn sm" data-reply="' + esc(c.token) + '" style="background:#1d6f5a;color:#fff">회신 확인</button>' : '') +
        (st === '완료' ? '' : '<button class="btn tog' + (st === '발송' ? ' back' : '') + '" data-tog="' + esc(c.token) + '">' + toggleLabel(c) + '</button>') +
        '<a class="btn sms sm" data-sms="' + esc(c.token) + '" href="' + esc(smsHrefOf(c)) + '"' + smsAttrTitle(c) + '>문자</a>' +
        '<button class="btn kakao sm" data-share="' + esc(c.token) + '">카톡</button>' +
        (isAdmin() ? '<button class="btn del sm" data-del="' + esc(c.token) + '">삭제</button>' : '') +
        '</div></div>';
    });
    html += '</div>';
  }
  html += '</div>';
  wrap.innerHTML = html;
  /* v75: 종류·검색은 다시 그리지 않고 행만 보이고 숨깁니다(입력 중 키보드·포커스 유지) */
  var kSel = wrap.querySelector('#kindFilter');
  var qInp = wrap.querySelector('#qFilter');
  function applyListFilter() {
    var q2 = normSearch(qInp ? qInp.value : '');
    var n = 0;
    wrap.querySelectorAll('#docList .list-row').forEach(function (row) {
      var ok = (!kSel || kSel.value === 'all' || row.getAttribute('data-kind') === kSel.value) &&
        (!q2 || String(row.getAttribute('data-q') || '').indexOf(q2) >= 0);
      row.style.display = ok ? '' : 'none';
      if (ok) n++;
    });
    var dl = wrap.querySelector('#docList');
    if (dl) dl.style.display = n ? '' : 'none';
    var de = wrap.querySelector('#docEmpty');
    if (de) {
      de.style.display = n ? 'none' : '';
      var dm = wrap.querySelector('#docEmptyMsg');
      if (dm) dm.textContent = emptyMsgText((kSel && kSel.value !== 'all') || !!q2);
    }
  }
  if (kSel) kSel.addEventListener('change', function () { KIND_FILTER = kSel.value; applyListFilter(); });
  if (qInp) {
    qInp.addEventListener('input', function () { SEARCH_Q = qInp.value; applyListFilter(); });
    qInp.addEventListener('search', function () { SEARCH_Q = qInp.value; applyListFilter(); });
  }
  wrap.querySelectorAll('.ftab').forEach(function (b) {
    b.addEventListener('click', function () { FILTER = b.getAttribute('data-f'); renderDash(list); });
  });
  wrap.querySelectorAll('.list-item').forEach(function (n) {
    n.addEventListener('click', function () { openDetail(n.getAttribute('data-token'), byToken[n.getAttribute('data-token')]); });
  });
  wrap.querySelectorAll('[data-share]').forEach(function (b) {
    b.addEventListener('click', function () {
      var c = byToken[b.getAttribute('data-share')];
      sendKakaoWithGuide(c, function () { markSent(c, null, '안내문 복사 · 발송으로 표시했습니다(아니면 [대기로])'); });
    });
  });
  wrap.querySelectorAll('[data-reply]').forEach(function (b) {
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      openReadonly(b.getAttribute('data-reply'), 'reply');
    });
  });
  wrap.querySelectorAll('[data-tog]').forEach(function (b) {
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleStatus(byToken[b.getAttribute('data-tog')]);
    });
  });
  wrap.querySelectorAll('[data-prev]').forEach(function (b) {
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      openReadonly(b.getAttribute('data-prev'), 'preview');
    });
  });
  wrap.querySelectorAll('[data-del]').forEach(function (b) {
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      deleteContract(byToken[b.getAttribute('data-del')]);
    });
  });
  bindSmsButtons(wrap, byToken, markSent);   // 문자로 보내기 — 기본 문자 앱이 바로 뜨고, 발송으로 표시
}
/* 두 지사 동시 발송 건 묶기: 같은 사람·같은 기간으로 계룡/논산이 10분 안에 만들어졌으면 한 건 */
function createdMs(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(s || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : NaN;
}
function pairDuoRows(list) {
  var used = {};
  list.forEach(function (c) {
    c._t2 = c._t2 || '';
    if (c._t2 || used[c.token] || isCloseType(c) || formOfDoc(c) !== 'contract' || c.branch !== '계룡') return;
    var best = null, gapBest = 1e12;
    list.forEach(function (o) {
      if (o.token === c.token || used[o.token] || o.branch !== '논산' || isCloseType(o) || formOfDoc(o) !== 'contract') return;
      if (o.name !== c.name || o.start !== c.start || o.end !== c.end) return;
      if (String(o.jumin || '') !== String(c.jumin || '')) return;
      var gap = Math.abs(createdMs(o.created) - createdMs(c.created));
      if (isNaN(gap) || gap > 10 * 60 * 1000) return;
      if (gap < gapBest) { gapBest = gap; best = o; }
    });
    if (best) { c._t2 = best.token; best._t2 = c.token; used[best.token] = 1; used[c.token] = 1; }
  });
}
function renderCreate() {
  var b = $('#adminbody');
  var d = new Date(), t = todayParts();
  var y1 = t.y + 1;
  var today = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  b.innerHTML = '<div class="wrap"><div class="card">' +
    '<h2>새 문서 링크 만들기</h2>' +
    '<div class="formrow"><label>양식</label><select id="c_type">' +
      '<option value="관리사님 계약서식">관리사님 계약서식 (계룡·논산)</option>' +
      '<option value="관리사님 계약서식 (세종봄다움)">관리사님 계약서식 (세종봄다움)</option>' +
      '<option value="서비스 종료안내문">서비스 종료안내문 (모니터링)</option>' +
      '<option value="산모계약서">산모계약서 (이용계약서·영수증)</option>' +
      '<optgroup label="내가 만든 양식" id="c_type_custom"></optgroup>' +
    '</select></div>' +
    '<div id="form_custom" class="hidden">' +
      '<div class="g2"><div class="formrow"><label>받는 분 성명</label><input id="q_name" placeholder="예: 홍길동"></div>' +
      '<div class="formrow"><label>연락처</label><input id="q_phone" placeholder="010-0000-0000" inputmode="numeric" autocomplete="off"></div></div>' +
      '<div class="g2"><div class="formrow"><label>시작일</label><input id="q_start" inputmode="numeric" autocomplete="off" placeholder="YYYY-MM-DD"></div>' +
      '<div class="formrow"><label>종료일</label><input id="q_end" inputmode="numeric" autocomplete="off" placeholder="YYYY-MM-DD"></div></div>' +
      '<div id="q_vars"></div>' +
    '</div>' +
    '<div id="form_contract">' +
      '<div class="formrow" id="c_branch_row"><label>지사</label><select id="c_branch"><option>계룡+논산</option><option>계룡</option><option>논산</option></select></div>' +
      '<div class="g2"><div class="formrow"><label>관리사 성명</label><input id="c_name" placeholder="예: 홍길동"></div>' +
      '<div class="formrow"><label>주민등록번호</label><input id="c_jumin" placeholder="000000-0000000" inputmode="numeric" autocomplete="off"></div></div>' +
      '<div class="g2"><div class="formrow"><label>연락처</label><input id="c_phone" placeholder="010-0000-0000" inputmode="numeric" autocomplete="off"></div>' +
      '<div class="formrow"><label>계약기간 시작</label><input id="c_start" placeholder="2026-11-20" inputmode="numeric" autocomplete="off" value="' + today + '"></div></div>' +
      '<div class="g2"><div class="formrow"><label>계약기간 종료</label><input id="c_end" placeholder="' + y1 + '-11-19" inputmode="numeric" autocomplete="off"></div>' +
      '<div class="formrow"><label>메모(선택)</label><input id="c_memo" placeholder=""></div></div>' +
      '<div class="formrow"><label>관리사 주소</label><input id="c_addr" placeholder="예: 대전광역시 유성구 대학로 99, 101동 1001호"></div>' +
    '</div>' +
    '<div id="form_close" class="hidden">' +
      '<div class="formrow"><label>이용자(산모) 성명</label><input id="x_name" placeholder="예: 윤슬기"></div>' +
      '<div class="muted small" style="margin:-4px 0 10px 2px">서비스 종료안내문은 계룡·논산 공통 문서입니다.</div>' +
      '<div class="g2"><div class="formrow"><label>연락처</label><input id="x_phone" placeholder="010-0000-0000" inputmode="numeric" autocomplete="off"></div>' +
      '<div class="formrow"><label>제공인력(관리사)</label><input id="x_worker" placeholder="예: 김용미"></div></div>' +
      '<div class="g2"><div class="formrow"><label>서비스 시작일</label><input id="x_start" inputmode="numeric" autocomplete="off" placeholder="YYYY-MM-DD"></div>' +
      '<div class="formrow"><label>서비스 종료일</label><input id="x_end" inputmode="numeric" autocomplete="off" placeholder="YYYY-MM-DD"></div></div>' +
      '<div class="g2"><div class="formrow"><label>이용유형(바우처)</label><input id="x_voucher" placeholder="예: A통합1"></div>' +
      '<div class="formrow"><label>서비스기간(일수)</label><input id="x_term" placeholder="예: 20일"></div></div>' +
      '<div class="g2"><div class="formrow"><label>기존 제공기간</label><input id="x_beforePeriod" placeholder="시작일·종료일 입력 시 자동"></div>' +
      '<div class="formrow"><label>변경 제공기간</label><input id="x_afterPeriod" placeholder="시작일·종료일 입력 시 자동"></div></div>' +
      '<div class="g2"><div class="formrow"><label>기존 제공인력</label><input id="x_beforeWorker" placeholder="자동"></div>' +
      '<div class="formrow"><label>변경 제공인력</label><input id="x_afterWorker" placeholder="자동">' +
      '<label class="mini"><input type="checkbox" id="x_same"> 변동없음</label></div></div>' +
      '<div class="g2"><div class="formrow"><label>변경 적용일</label><input id="x_apply" inputmode="numeric" autocomplete="off" placeholder="YYYY-MM-DD"></div>' +
      '<div class="formrow"><label>메모(선택)</label><input id="x_memo" placeholder=""></div></div>' +
    '</div>' +
    '<div id="form_sanmo" class="hidden">' +
      '<div class="muted small" style="margin:-4px 0 10px 2px">산모계약서는 7쪽 원본 그대로 — 3쪽 동의 4항목과 서명 3곳(신청인·이용자·영수증)을 산모님이 직접 쓰고, 나머지는 아래 내용으로 채워집니다.</div>' +
      '<div class="formrow"><label>지사</label><select id="s_branch"><option value="계룡">가온누리산후도우미 (계룡)</option><option value="논산">가온누리산후도우미 (논산)</option><option value="세종">봄다움산후도우미 (세종)</option></select></div>' +
      '<div class="g2"><div class="formrow"><label>이용자(산모) 성명</label><input id="s_name" placeholder="예: 윤슬기"></div>' +
      '<div class="formrow"><label>생년월일</label><input id="s_birth" inputmode="numeric" autocomplete="off" placeholder="YYYY-MM-DD"></div></div>' +
      '<div class="g2"><div class="formrow"><label>연락처</label><input id="s_phone" placeholder="010-0000-0000" inputmode="numeric" autocomplete="off"></div>' +
      '<div class="formrow"><label>주소</label><input id="s_addr" placeholder="예: 논산시 시민로 340-1, 101동 1001호"></div></div>' +
      '<div class="g2"><div class="formrow"><label>계약기간 시작</label><input id="s_start" inputmode="numeric" autocomplete="off" placeholder="YYYY-MM-DD"></div>' +
      '<div class="formrow"><label>계약기간 종료</label><input id="s_end" inputmode="numeric" autocomplete="off" placeholder="YYYY-MM-DD"></div></div>' +
      '<div class="g2"><div class="formrow"><label>일수(일간)</label><input id="s_days" inputmode="numeric" autocomplete="off" placeholder="시작·종료일 입력 시 자동"></div>' +
      '<div class="formrow"><label>총 금액 (표준서비스)</label><input id="s_total" inputmode="numeric" autocomplete="off" placeholder="예: 1,644,000"></div></div>' +
      '<div class="g2"><div class="formrow"><label>정부지원금</label><input id="s_gov" inputmode="numeric" autocomplete="off" placeholder="예: 1,479,600"></div>' +
      '<div class="formrow"><label>본인부담금</label><input id="s_self" inputmode="numeric" autocomplete="off" placeholder="예: 164,400"></div></div>' +
      '<div class="g2"><div class="formrow"><label>추가(부가)서비스 금액 (선택)</label><input id="s_add" inputmode="numeric" autocomplete="off" placeholder="없으면 비움"></div>' +
      '<div class="formrow"><label>부가서비스 내용 (선택)</label><input id="s_addMemo" autocomplete="off" placeholder="예: 첫째 등하원 서비스"></div></div>' +
      '<div class="muted small" style="margin:-4px 0 10px 2px">6쪽 계약금액 산출내역은 위 금액으로 자동 계산됩니다 — 표준+부가·본인부담, 부가가 없으면 해당없음. 추가금은 본인부담으로 계산합니다.</div>' +
      '<div class="g2"><div class="formrow"><label>제공인력(1) 성명</label><input id="s_worker" placeholder="예: 이소원"></div>' +
      '<div class="formrow"><label>제공인력(1) 연락처</label><input id="s_workerPhone" placeholder="010-0000-0000" inputmode="numeric" autocomplete="off"></div></div>' +
      '<div class="g2"><div class="formrow"><label>제공인력(2) 성명 (선택)</label><input id="s_worker2" placeholder="쌍둥이(C형) 등 2인 배정 시"></div>' +
      '<div class="formrow"><label>제공인력(2) 연락처 (선택)</label><input id="s_workerPhone2" placeholder="010-0000-0000" inputmode="numeric" autocomplete="off"></div></div>' +
      '<div class="muted small" style="margin:-4px 0 10px 2px">두 분을 적으면 4쪽 계약서에 제공인력(1)·(2)로 나란히 찍힙니다. 한 분이면 (2)는 비워 두세요(인쇄란 그대로 빈칸).</div>' +
      '<div class="formrow"><label>영수증 거래번호 (7쪽)</label><input id="s_txn" autocomplete="off" placeholder="비우면 시작일 기준 자동 (예: 20261211-1)">' +
      '<div class="muted small" style="margin:4px 0 0 2px;line-height:1.5">서비스시작일(YYYYMMDD)-순번입니다. 같은 날 여러 건이면 -1부터 차례로 붙습니다(계약서_작성규칙).</div></div>' +
      '<div class="formrow"><label>메모(선택)</label><input id="s_memo" placeholder=""></div>' +
    '</div>' +
    '<div class="formrow" style="margin-top:14px"><label>회신받을 이메일 (선택)</label>' +
    '<input id="c_mail" type="email" inputmode="email" autocomplete="off" placeholder="예: name@example.com">' +
    '<div class="muted small" style="margin:4px 0 0 2px;line-height:1.5">비워두면 드라이브 보관 폴더(종료안내문·산모계약서·관리사계약서)에만 저장합니다. 적으면 서명이 끝났을 때 완성된 PDF를 이 이메일로도 보내 드립니다.</div></div>' +
    '<div id="c_blank" class="blankalert hidden" role="alert" style="margin-top:16px"></div>' +
    '<div style="margin-top:16px"><button class="btn" id="c_ok">링크 만들기</button></div>' +
    '<div id="c_result" style="margin-top:12px"></div>' +
    '</div><button class="btn ghost" id="c_back">목록으로</button></div>';
  b.querySelector('#c_back').addEventListener('click', function () { refreshList(); });

  /* v57: 빈 칸을 채우면 그 칸의 빨간 표시를 지우고, 모두 채우면 안내 상자를 닫습니다.
     날짜를 넣으면 일수·제공기간처럼 자동으로 채워지는 칸도 함께 지워집니다. */
  function afterBlankFix() {
    Array.prototype.slice.call(b.querySelectorAll('.blank')).forEach(function (n) {
      if (String(n.value == null ? '' : n.value).trim()) unmarkBlankField(n);
    });
    var box = b.querySelector('#c_blank');
    if (box && !b.querySelector('.blank')) hideBlankAlert(box);
  }
  if (!b._blankBound) {            // renderCreate 를 다시 불러도 한 번만 연결합니다
    b.addEventListener('input', afterBlankFix);
    b.addEventListener('change', afterBlankFix);
    b._blankBound = 1;
  }

  /* 숫자만 입력해도 전화번호·날짜·주민번호에 하이픈 자동 (다른 input 처리보다 먼저 연결) */
  [['c_phone', fmtPhone], ['c_jumin', fmtJumin], ['c_start', fmtDate], ['c_end', fmtDate],
   ['x_phone', fmtPhone], ['x_start', fmtDate], ['x_end', fmtDate], ['x_apply', fmtDate],
   ['q_phone', fmtPhone], ['q_start', fmtDate], ['q_end', fmtDate],
   ['s_phone', fmtPhone], ['s_birth', fmtDate], ['s_start', fmtDate], ['s_end', fmtDate], ['s_workerPhone', fmtPhone], ['s_workerPhone2', fmtPhone]
  ].forEach(function (p) { attachAutoFormat(b.querySelector('#' + p[0]), p[1]); });

  /* 산모계약서: 시작·종료일을 넣으면 일수(일간)를 자동 계산 */
  function syncDays() {
    var st = cv0('s_start'), en = cv0('s_end');
    var el2 = b.querySelector('#s_days');
    if (!el2 || el2.dataset.touched) return;
    var m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(st), m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(en);
    if (!m1 || !m2) return;
    var d1 = new Date(+m1[1], +m1[2] - 1, +m1[3]), d2 = new Date(+m2[1], +m2[2] - 1, +m2[3]);
    var n = Math.round((d2 - d1) / 86400000) + 1;
    if (n > 0) el2.value = String(n);
  }
  function cv0(id) { var e = b.querySelector('#' + id); return e ? String(e.value || '').trim() : ''; }
  /* v62: 거래번호 — 시작일이 들어오면 비어 있는 칸에 YYYYMMDD-순번을 자동으로 채웁니다 */
  function syncTxn() {
    var te = b.querySelector('#s_txn');
    if (!te || te.dataset.touched) return;
    var v = txnAuto(cv0('s_start').replace(/\./g, '-'));
    if (v) te.value = v;
  }
  ['s_start', 's_end'].forEach(function (id) {
    var e = b.querySelector('#' + id); if (e) e.addEventListener('input', syncDays);
  });
  ['s_start'].forEach(function (id) {
    var e = b.querySelector('#' + id); if (e) e.addEventListener('input', syncTxn);
  });
  var txnEl0 = b.querySelector('#s_txn');
  if (txnEl0) {
    txnEl0.addEventListener('input', function () { txnEl0.dataset.touched = '1'; });
    syncTxn();
  }
  var sdEl = b.querySelector('#s_days');
  if (sdEl) sdEl.addEventListener('input', function () { sdEl.dataset.touched = '1'; });

  /* 산모계약서: 총액·정부지원금을 넣으면 본인부담금을 채웁니다 (직접 고친 칸은 그대로) */
  function syncSanmoSelf() {
    var sf = b.querySelector('#s_self');
    if (!sf || sf.dataset.touched) return;
    var tt = cv0('s_total').replace(/[^0-9]/g, ''), gg = cv0('s_gov').replace(/[^0-9]/g, '');
    if (!tt || !gg) return;
    var n2 = Number(tt) - Number(gg);
    if (n2 >= 0) sf.value = String(n2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  ['s_total', 's_gov'].forEach(function (id) {
    var e = b.querySelector('#' + id); if (e) e.addEventListener('input', syncSanmoSelf);
  });
  var selfEl = b.querySelector('#s_self');
  if (selfEl) selfEl.addEventListener('input', function () { selfEl.dataset.touched = '1'; });

  /* 양식 전환 */
  var sel = b.querySelector('#c_type');
  var TPL = {};
  function showForm() {
    clearBlankMarks(b); hideBlankAlert(b.querySelector('#c_blank'));   // v57: 양식을 바꾸면 이전 양식의 공란 표시를 지웁니다
    var custom = sel.value.indexOf('tpl:') === 0;
    var close = sel.value === '서비스 종료안내문';
    var sanmo = sel.value === '산모계약서';
    var sejong = sel.value.indexOf('세종') >= 0;      // v47: 세종(봄다움)은 지사 선택 없이 업체가 고정입니다
    b.querySelector('#form_contract').classList.toggle('hidden', custom || close || sanmo);
    b.querySelector('#form_close').classList.toggle('hidden', custom || !close);
    b.querySelector('#form_sanmo').classList.toggle('hidden', custom || !sanmo);
    b.querySelector('#form_custom').classList.toggle('hidden', !custom);
    var br = b.querySelector('#c_branch_row');
    if (br) br.classList.toggle('hidden', sejong);
    if (custom) buildCustomForm(sel.value.slice(4));
  }
  function buildCustomForm(id) {
    var t = TPL[id];
    var box = b.querySelector('#q_vars');
    if (!box || !t) return;
    var skip = ['이름', '성명', '연락처', '전화', '휴대폰', '시작일', '계약시작', '종료일', '계약종료', '기간', '작성일'];
    var vars = (t.vars || []).filter(function (v) { return skip.indexOf(v) < 0; });
    if (!vars.length) { box.innerHTML = ''; return; }
    var h = '<div class="muted small" style="margin:6px 0 2px 2px">이 양식의 자동입력 항목</div>';
    vars.forEach(function (v) {
      h += '<div class="formrow"><label>' + esc(v) + '</label><input class="q_var" data-var="' + esc(v) + '" placeholder="' + esc(v) + '"></div>';
    });
    box.innerHTML = h;
  }
  sel.addEventListener('change', showForm);
  CustomDoc.listTemplates().then(function (r) {
    if (!r || !r.ok) return;
    var grp = b.querySelector('#c_type_custom');
    if (!grp) return;
    (r.list || []).forEach(function (t) {
      TPL[t.id] = t;
      var o = document.createElement('option');
      o.value = 'tpl:' + t.id;
      o.textContent = t.name;
      grp.appendChild(o);
    });
    if (!(r.list || []).length && grp) grp.label = '내가 만든 양식 (없음)';
  }).catch(function () { });

  /* 종료안내문 입력 자동 채우기 (직접 고친 칸은 그대로 둠) */
  function cv(id) { var e = $('#' + id); return e ? e.value.trim() : ''; }
  function syncClose() {
    var st = cv('x_start'), en = cv('x_end');
    var term = cv('x_term').replace(/[^0-9]/g, '');
    var w = cv('x_worker');
    var period = (st && en) ? (st + ' ~ ' + en + (term ? ' (' + term + '\uC77C)' : '')) : '';
    var bp = $('#x_beforePeriod'), ap = $('#x_afterPeriod');
    if (bp && !bp.dataset.touched) bp.value = period;
    if (ap && !ap.dataset.touched) ap.value = period;
    var bw = $('#x_beforeWorker'), aw = $('#x_afterWorker');
    var same = $('#x_same') && $('#x_same').checked;
    if (bw && !bw.dataset.touched) bw.value = w;
    if (aw && !aw.dataset.touched) aw.value = same ? '변동없음' : w;
    var apd = $('#x_apply');
    if (apd && !apd.dataset.touched) apd.value = st;
  }
  ['x_start', 'x_end', 'x_term', 'x_worker'].forEach(function (id) {
    var e = $('#' + id); if (e) e.addEventListener('input', syncClose);
  });
  ['x_beforePeriod', 'x_afterPeriod', 'x_beforeWorker', 'x_afterWorker', 'x_apply'].forEach(function (id) {
    var e = $('#' + id); if (e) e.addEventListener('input', function () { e.dataset.touched = '1'; });
  });
  var sameBox = $('#x_same');
  if (sameBox) sameBox.addEventListener('change', function () {
    var aw = $('#x_afterWorker');
    if (!aw) return;
    if (sameBox.checked) { aw.value = '변동없음'; delete aw.dataset.touched; }
    else { aw.dataset.touched = '1'; aw.value = cv('x_worker'); }
  });

  b.querySelector('#c_ok').addEventListener('click', function () {
    var type = sel.value;
    var tplId = type.indexOf('tpl:') === 0 ? type.slice(4) : '';
    var close = type === '서비스 종료안내문';
    var sanmo = type === '산모계약서';
    var p, item;
    /* v57: 공란이 하나라도 있으면 만들기(=발송) 요청을 보내지 않습니다 */
    clearBlankMarks(b);
    var blanks = createBlanks(createFormKind(type), b);
    if (blanks.length) {
      blanks.forEach(function (x) { markBlankField(x.el); });
      showBlankAlert(b.querySelector('#c_blank'), blanks.map(function (x) { return x.label; }));
      focusBlankNode(blanks[0].el);
      return;
    }
    hideBlankAlert(b.querySelector('#c_blank'));
    if (tplId) {
      var t = TPL[tplId];
      if (!t) { toast('양식을 다시 골라 주세요'); return; }
      var pf = {};
      b.querySelectorAll('.q_var').forEach(function (inp) {
        var v = String(inp.value || '').trim();
        if (v) pf[inp.getAttribute('data-var')] = v;
      });
      p = {
        action: 'create', sid: SID, templateId: tplId, type: t.name, branch: '공통',
        mail: cv('c_mail'),
        name: cv('q_name'), phone: cv('q_phone'),
        start: cv('q_start'), end: cv('q_end'),
        prefill: pf
      };
      if (!p.name) { toast('받는 분 성명을 입력해 주세요'); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.start) || !/^\d{4}-\d{2}-\d{2}$/.test(p.end)) { toast('시작일·종료일을 YYYY-MM-DD로 입력해 주세요'); return; }
      item = { token: '', type: t.name, templateId: tplId, templateName: t.name, branch: '', name: p.name, phone: p.phone, start: p.start, end: p.end, mail: p.mail };
    } else if (sanmo) {
      var sBranch = cv('s_branch') || '논산';   // v76: 계룡/논산/세종 — 계룡은 제공기관(주소·연락처)이 다른 서식
      if (sBranch !== '계룡' && sBranch !== '논산' && sBranch !== '세종') sBranch = '논산';
      p = {
        action: 'create', sid: SID, type: type, branch: sBranch,
        mail: cv('c_mail'),
        name: cv('s_name'),
        birth: cv('s_birth'),
        phone: cv('s_phone'),
        address: cv('s_addr'),
        start: cv('s_start'),
        end: cv('s_end'),
        memo: cv('s_memo'),
        prefill: {
          jisa: sBranch,   // v76: 지사 표시 — 계약목록·문서에 함께 저장됩니다
          birth: cv('s_birth'),
          days: cv('s_days').replace(/[^0-9]/g, ''),
          total: cv('s_total'), gov: cv('s_gov'), self: cv('s_self'),
          add: cv('s_add'), addMemo: cv('s_addMemo'),
          worker: cv('s_worker'), workerPhone: cv('s_workerPhone'),
          worker2: cv('s_worker2'), workerPhone2: cv('s_workerPhone2'),
          txn: cv('s_txn') || txnAuto(cv('s_start'))   // v62: 영수증 거래번호(비우면 시작일-순번 자동)
        }
      };
      if (!p.name) { toast('이용자(산모) 성명을 입력해 주세요'); return; }
      if (p.birth && !/^\d{4}-\d{2}-\d{2}$/.test(p.birth)) { toast('생년월일을 YYYY-MM-DD로 입력해 주세요'); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.start) || !/^\d{4}-\d{2}-\d{2}$/.test(p.end)) { toast('계약기간을 YYYY-MM-DD로 입력해 주세요'); return; }
      item = { token: '', type: type, branch: p.branch, prefill: p.prefill, name: p.name, phone: p.phone, start: p.start, end: p.end, mail: p.mail };
    } else if (close) {
      var st = cv('x_start'), en = cv('x_end'), ap = cv('x_apply') || st;
      var jm = function (ds) {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ds || '');
        return m ? { y: m[1], m: m[2], d: m[3] } : { y: '', m: '', d: '' };
      };
      var pe = jm(en), pa = jm(ap);
      p = {
        action: 'create', sid: SID, type: type,
        mail: cv('c_mail'),
        name: cv('x_name'),
        phone: cv('x_phone'),
        start: st, end: en,
        memo: cv('x_memo'),
        prefill: {
          user: cv('x_name'), phone: cv('x_phone'), worker: cv('x_worker'),
          voucher: cv('x_voucher'), term: cv('x_term'),
          endY: pe.y, endM: pe.m, endD: pe.d,
          applyY: pa.y, applyM: pa.m, applyD: pa.d,
          startDate: st, endDate: en,
          beforePeriod: cv('x_beforePeriod'), beforeWorker: cv('x_beforeWorker'),
          afterPeriod: cv('x_afterPeriod'), afterWorker: cv('x_afterWorker')
        }
      };
      if (!p.name) { toast('이용자(산모) 성명을 입력해 주세요'); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.end)) { toast('서비스 종료일을 선택해 주세요'); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ap)) { toast('변경 적용일을 선택해 주세요'); return; }
      item = { token: '', type: type, branch: '', name: p.name, phone: p.phone, start: p.start, end: p.end, mail: p.mail };
    } else {
      p = {
        action: 'create', sid: SID, type: type,
        mail: cv('c_mail'),
        branch: /세종/.test(type) ? '세종' : cv('c_branch'),   // v47: 세종(봄다움) 계약서식
        name: cv('c_name'),
        jumin: cv('c_jumin'),
        phone: cv('c_phone'),
        address: cv('c_addr'),
        start: cv('c_start'),
        end: cv('c_end'),
        memo: cv('c_memo'),
        prefill: /세종/.test(type) ? { jisa: '세종' } : {}
      };
      if (!p.name) { toast('성명을 입력해 주세요'); return; }
      if (!/^\d{6}-?\d{7}$/.test(p.jumin)) { toast('주민등록번호 형식을 확인해 주세요'); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.start) || !/^\d{4}-\d{2}-\d{2}$/.test(p.end)) { toast('계약기간을 YYYY-MM-DD로 입력해 주세요'); return; }
      item = { token: '', type: type, branch: p.branch, prefill: p.prefill, name: p.name, phone: p.phone, start: p.start, end: p.end, mail: p.mail };
    }
    var mailChk = cv('c_mail');
    if (mailChk && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mailChk)) { toast('회신받을 이메일 주소를 확인해 주세요'); return; }
    this.disabled = true;
    var btn0 = this;
    var doneBtn = function () { if (btn0) btn0.disabled = false; };
    if (!close && p.branch === '계룡+논산') {          // v54: 두 통이 아니라 한 통(7쪽)으로 만듭니다
      api(p).then(function (r) {
        doneBtn();
        if (!r.ok) { toast('실패: ' + (r.error || '오류')); return; }
        item.token = r.token;
        item.branch = '계룡+논산';
        if (sanmo && p.prefill && p.prefill.txn) {
          var sq2 = txnSeqBase(); sq2[p.start] = (sq2[p.start] || 0) + 1;
        }
        showCreated(item, '');
      }).catch(function () { doneBtn(); toast('네트워크 오류'); });
      return;
    }
    api(p).then(function (r) {
      doneBtn();
      if (!r.ok) { toast('실패: ' + (r.error || '오류')); return; }
      item.token = r.token;
      if (sanmo && p.prefill && p.prefill.txn) {          // v62: 다음 건이 같은 날 -2로 이어지게 순번을 올립니다
        var sq = txnSeqBase(); sq[p.start] = (sq[p.start] || 0) + 1;
      }
      showCreated(item, '');
    }).catch(function () { doneBtn(); toast('네트워크 오류'); });
  });
}
/* 새 문서 결과 상자 (카톡 배너·문자로 보내기·안내문 복사) */
function showCreated(it, warn) {
  var box = $('#c_result');
  if (!box) return;
  var cl = isCloseType(it);
  var link = certLink(it);
  box.innerHTML = '<div class="muted small" style="margin-bottom:6px">' +
    (warn ? '<b style="color:var(--danger)">' + esc(warn) + '</b><br>' : '') +
    (it.templateId ? esc(docTypeLabel(it)) + ' 링크가 만들어졌습니다. 받는 분께 링크를 보내 주세요.'
      : cl ? '종료안내문 링크가 만들어졌습니다. 산모님께 링크를 보내 주세요.'
      : (isSanmoType(it) ? ('산모계약서(7쪽 원본·' + brandOf(it) + ') 링크가 만들어졌습니다. 산모님께 링크를 보내 주세요.')
      : (it._t2 ? '계룡·논산 계약서 2건이 만들어졌습니다. <b>링크 1개</b>로 두 문서를 함께 서명받습니다.'
        : (isBothBranch(it.branch) ? '계룡·논산 계약서 한 통(7쪽: 동의·보안각서·계룡계약서·논산계약서)이 만들어졌습니다. <b>링크 1개</b>로 한 번에 서명받습니다.'
        : ((it.branch === '세종' ? '세종(봄다움) 관리사 계약서 4쪽 링크가 만들어졌습니다. ' : '계약 링크가 만들어졌습니다. ') + '관리사님께 링크를 보내 주세요.'))))) +
    (it.mail ? '<br>서명이 끝나면 완성된 PDF를 <b>' + esc(it.mail) + '</b>으로도 발송합니다(드라이브 보관은 그대로).'
      : '<br>회신 이메일을 비워 두어 드라이브 보관 폴더에만 저장합니다.') + '</div>' +
    '<div class="copyrow"><input id="c_link" readonly value="' + esc(link) + '"></div>' +
    '<div class="copybtns wrapbtns">' +
      '<button class="btn kakao" id="c_kakao">카톡 배너 보내기</button>' +
      '<a class="btn sms" id="c_sms" href="' + esc(smsHrefOf(it)) + '"' + smsAttrTitle(it) + '>문자로 보내기</a>' +
      '<button class="btn gray" id="c_copy">링크만 복사</button>' + '</div>' +
    '<div class="muted small" style="margin-top:8px;line-height:1.5">카톡은 <b>배너(카드)</b>만 보내면 본문이 비어 보입니다. [카톡 배너 보내기]를 누르면 <b>안내문 복사 확인창</b>이 열립니다. 안내문을 카톡방에 먼저 붙여넣어 보내신 뒤, 확인창의 [카톡 배너 보내기]를 눌러 주세요. 복사가 끝나면 <b>발송</b>으로 표시되고 시트에도 반영됩니다.</div>';
  var smsEl = box.querySelector('#c_sms');
  if (smsEl) smsEl.addEventListener('click', function () {
    if (!smsNumber(it)) toast('연락처가 없습니다. 문자 앱에서 받는 사람을 골라 주세요.');
    markSent(it, null, '문자 앱을 열었습니다 · 발송으로 표시했어요(아니면 [대기로])', true);
  });
  var kakaoEl = box.querySelector('#c_kakao');
  if (kakaoEl) kakaoEl.addEventListener('click', function () { sendKakaoWithGuide(it, function () { markSent(it, null, '', true); }); });
  var copyEl = box.querySelector('#c_copy');
  if (copyEl) copyEl.addEventListener('click', function () {
    var inp = box.querySelector('#c_link');
    if (inp) { try { inp.select(); } catch (e) { } }
    if (copyTextNow(link)) { toast('링크를 복사했습니다'); return; }
    copyText(link).then(function (ok) {
      toast(ok ? '링크를 복사했습니다' : '복사가 막혔습니다 · 링크를 길게 눌러 복사해 주세요');
    });
  });
}
function refreshList() {
  api({ action: 'list', sid: SID }).then(function (r) { if (r.ok) renderDash(r.list); });
}

/* 문자·카톡 전달용 안내문 원클릭 복사
   · copyTextNow: 클릭 이벤트 안에서 **동기**로 복사 — 카톡 앱/팝업이 포커스를 가져가기 전에 끝납니다.
   · copyText: 남은 호출부 호환용. 동기 복사를 먼저 시도하고, 막힌 브라우저에서만 비동기 클립보드.
   · v58(2026-12-09) 휴대폰에서 실제로 들어가게 고침:
     예전에는 readonly 칸을 화면 밖에 두고 ta.select() 했습니다. iOS Safari는 readonly 칸의 select()를
     무시해서 선택이 잡히지 않는데 execCommand('copy')는 true를 돌려줘, 화면에는 '복사했습니다'가 뜨고
     클립보드에는 아무것도 안 들어가는 거짓 성공이 있었습니다.
     → ① contentEditable/readOnly 를 잠깐 풀어 실제로 선택되게 하고(clipboard.js와 같은 방식),
       ② 선택이 글자 전체에 잡혔는지 확인한 뒤에만 복사하고,
       ③ 안 잡히면 실패로 돌려 비동기 클립보드 → 안내문 창 순서로 넘어갑니다. */
function copyTextNow(text) {
  var ok = false, ta = null, prev = null;
  var val = (text == null) ? '' : String(text);
  if (!val) return false;
  try { prev = document.activeElement; } catch (e) { prev = null; }
  try {
    ta = document.createElement('textarea');
    ta.value = val;
    ta.setAttribute('readonly', '');
    ta.setAttribute('aria-hidden', 'true');
    ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.left = '-9999px';
    ta.style.fontSize = '16px'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    try { ta.contentEditable = 'true'; } catch (e) {}     // iOS: 선택이 잡히게
    try { ta.readOnly = false; } catch (e) {}
    try { ta.focus({ preventScroll: true }); } catch (e) { try { ta.focus(); } catch (e2) {} }
    ta.select();
    try { ta.setSelectionRange(0, val.length); } catch (e) {}
    var picked = true;
    try { picked = (ta.selectionEnd - ta.selectionStart) >= val.length; } catch (e) { picked = true; }
    if (picked) ok = document.execCommand('copy');           // 선택이 안 잡혔으면 복사하지 않는다(거짓 성공 방지)
  } catch (e) { ok = false; }
  try { if (ta && ta.parentNode) ta.parentNode.removeChild(ta); } catch (e) {}
  try { if (prev && prev.focus) prev.focus(); } catch (e) {}
  return !!ok;
}
function copyText(text) {
  if (copyTextNow(text)) return Promise.resolve(true);
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).then(function () { return true; })
      .catch(function () { return false; });
  }
  return Promise.resolve(false);
}
function openDetail(token, row) {
  api({ action: 'detail', sid: SID, token: token }).then(function (r) {
    if (!r.ok) { toast('불러오지 못했습니다'); return; }
    var c = r.item;
    if (row && row._t2) c._t2 = row._t2;
    var sheet = el('<div class="sheet"><div class="panel" style="max-height:92vh;overflow:auto">' +
      '<h3>' + (c.no ? '<span class="chip no" style="vertical-align:middle;margin-right:6px">No.' + esc(c.no) + '</span>' : '') + esc(c.name) + ((isCloseType(c) || c.templateId) ? '' : ' · ' + esc(branchLabelOf(c)) + '지사') + '</h3>' +
      '<div class="muted small">' + esc(docTypeLabel(c)) + ' · ' + esc(c.start || '') + (c.end ? ' ~ ' + esc(c.end) : '') + ' · <span class="chip ' + chipClsOf(c) + '" id="d_chip">' + stOf(c) + '</span></div>' +
      '<div class="card" style="margin:14px 0 0;padding:12px">' +
      (c.templateId
        ? '<div class="kv"><span class="k">양식</span><span class="v">' + esc(c.templateName || c.type || '') + '</span></div>' +
          '<div class="kv"><span class="k">기간</span><span class="v">' + esc(c.start || '-') + ' ~ ' + esc(c.end || '-') + '</span></div>'
        : isCloseType(c)
        ? '<div class="kv"><span class="k">이용유형</span><span class="v">' + esc((c.prefill || {}).voucher || '-') + ((c.prefill || {}).term ? ' · ' + esc(c.prefill.term) : '') + '</span></div>' +
          '<div class="kv"><span class="k">제공인력</span><span class="v">' + esc((c.prefill || {}).worker || '-') + '</span></div>' +
          '<div class="kv"><span class="k">변경내역</span><span class="v">' + esc((c.prefill || {}).afterPeriod || '-') + ' / ' + esc((c.prefill || {}).afterWorker || '-') + '</span></div>'
        : (isSanmoType(c)
          ? '<div class="kv"><span class="k">생년월일</span><span class="v">' + esc(c.birth || (c.prefill || {}).birth || '-') + '</span></div>' +
            '<div class="kv"><span class="k">주소</span><span class="v">' + esc(c.address || '-') + '</span></div>' +
            '<div class="kv"><span class="k">일수·금액</span><span class="v">' + esc((c.prefill || {}).days ? (c.prefill.days + '일') : '-') +
            ' · 총 ' + esc((c.prefill || {}).total || '-') + ' / 정부 ' + esc((c.prefill || {}).gov || '-') + ' / 본인 ' + esc((c.prefill || {}).self || '-') + '</span></div>' +
            '<div class="kv"><span class="k">제공인력(1)</span><span class="v">' + esc((c.prefill || {}).worker || '-') + ((c.prefill || {}).workerPhone ? ' · ' + esc(c.prefill.workerPhone) : '') + '</span></div>' +
            ((c.prefill || {}).worker2
              ? '<div class="kv"><span class="k">제공인력(2)</span><span class="v">' + esc(c.prefill.worker2) + ((c.prefill || {}).workerPhone2 ? ' · ' + esc(c.prefill.workerPhone2) : '') + '</span></div>'
              : '')
          : '<div class="kv"><span class="k">주민번호</span><span class="v">' + esc(c.jumin || '-') + '</span></div>' +
            '<div class="kv"><span class="k">주소</span><span class="v">' + esc(c.address || '-') + '</span></div>')) +
      '<div class="kv"><span class="k">연락처</span><span class="v">' + esc(c.phone || '-') + '</span></div>' +
      '<div class="kv"><span class="k">회신 이메일</span><span class="v">' + esc(c.mail || '-') + '</span></div>' +
      (c._t2 ? '<div class="kv"><span class="k">발송</span><span class="v">계룡·논산 동시 발송 · 링크 1개</span></div>' : '') +
      '<div class="kv"><span class="k">생성</span><span class="v">' + esc(c.created || '-') + '</span></div>' +
      '<div class="kv"><span class="k">완료</span><span class="v">' + esc(c.done || '-') + '</span></div>' +
      '</div>' +
      '<div class="copybtns wrapbtns">' +
        '<button class="btn kakao" id="d_kakao">카톡 배너 보내기</button>' +
        '<a class="btn sms" id="d_sms" href="' + esc(smsHrefOf(c)) + '"' + smsAttrTitle(c) + '>문자로 보내기</a>' +
        '</div>' +
      '<div class="copybtns wrapbtns" style="margin-top:8px">' +
      '<button class="btn gray" id="d_prev">' + (stOf(c) === '완료' ? '문서 미리보기' : '미리보기') + '</button>' +
      (stOf(c) === '완료' ? '<button class="btn" id="d_reply" style="background:#1d6f5a;color:#fff">회신 확인</button>' : '') +
      (stOf(c) === '완료' ? '' : '<button class="btn tog' + (stOf(c) === '발송' ? ' back' : '') + '" id="d_tog">' + toggleLabel(c) + '</button>') +
      (isAdmin() ? '<button class="btn del" id="d_del">삭제</button>' : '') + '</div>' +
      '<div id="d_sigs" style="margin-top:12px"></div>' +
      '<div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap">' +
        '<button class="btn" id="d_pdf" style="flex:1;min-width:130px">최종 PDF 보기</button>' +
        '<button class="btn" id="d_dl" style="flex:1;min-width:130px;background:#0f5fa8">PDF 다운로드</button>' +
        '<button class="btn" id="d_print" style="flex:1;min-width:130px;background:#374151">인쇄</button></div>' +
      '<div id="d_view" style="margin-top:12px"></div>' +
      '<div style="margin-top:14px"><button class="btn gray" id="d_close">닫기</button></div>' +
      '</div></div>');
    document.body.appendChild(sheet);
    sheet.querySelector('#d_close').addEventListener('click', function () { sheet.remove(); });
    function paintChip() {
      var chip = sheet.querySelector('#d_chip');
      if (chip) { chip.className = 'chip ' + chipClsOf(c); chip.textContent = stOf(c); }
      var tg = sheet.querySelector('#d_tog');
      if (tg) { tg.textContent = toggleLabel(c); tg.className = 'btn tog' + (stOf(c) === '발송' ? ' back' : ''); }
    }
    var dsms = sheet.querySelector('#d_sms');
    if (dsms) dsms.addEventListener('click', function () {
      if (!smsNumber(c)) toast('연락처가 없습니다. 문자 앱에서 받는 사람을 골라 주세요.');
      markSent(c, paintChip);
    });
    var dkakao = sheet.querySelector('#d_kakao');
    if (dkakao) dkakao.addEventListener('click', function () {
      sendKakaoWithGuide(c, function () { markSent(c, paintChip, '안내문 복사 · 발송으로 표시했습니다'); });
    });
    sheet.querySelector('#d_prev').addEventListener('click', function () { sheet.remove(); openReadonly(token, 'preview'); });
    var drep = sheet.querySelector('#d_reply');
    if (drep) drep.addEventListener('click', function () { sheet.remove(); openReadonly(token, 'reply'); });
    var dtog = sheet.querySelector('#d_tog');
    if (dtog) dtog.addEventListener('click', function () {
      var target = stOf(c) === '발송' ? '대기' : '발송';
      Promise.all(tokensOf(c).map(function (t) {
        return api({ action: 'setstatus', sid: SID, token: t, status: target }).catch(function () { return { ok: false }; });
      })).then(function (rs) {
        if (!rs[0] || !rs[0].ok) { toast('상태를 바꾸지 못했습니다'); return; }
        c.status = target;
        setStatusLocal(tokensOf(c), target);
        paintChip();
        toast(target === '발송' ? '발송으로 표시했습니다' : '대기로 되돌렸습니다');
        renderDash(_lastList);
      });
    });
    var ddel = sheet.querySelector('#d_del');
    if (ddel) ddel.addEventListener('click', function () {
      deleteContract(c, function () { sheet.remove(); });
    });
    if (c.signs && Object.keys(c.signs).length) {
      var h = '<div class="muted small" style="margin-bottom:6px">서명</div><div style="display:flex;gap:8px;flex-wrap:wrap">';
      Object.keys(c.signs).forEach(function (id) {
        h += '<div class="sigbox" style="flex:1;min-width:90px"><img src="' + c.signs[id] + '" alt="서명"></div>';
      });
      sheet.querySelector('#d_sigs').innerHTML = h + '</div>';
    }
    var dpdf = sheet.querySelector('#d_pdf');
    if (dpdf) dpdf.addEventListener('click', function () {
      var btn = this;
      if (!c.pdfUrl) { toast('완료된 문서가 없습니다'); return; }
      btn.disabled = true; btn.textContent = '불러오는 중…';
      api({ action: 'pdf', sid: SID, token: token }).then(function (rr) {
        btn.disabled = false; btn.textContent = '최종 PDF 보기';
        if (!rr.ok || !rr.pdf) { toast('PDF 오류: ' + ((rr && (rr.error || rr.message)) || 'unknown')); return; }
        var view = sheet.querySelector('#d_view');
        view.innerHTML = '<div class="docpreview" id="dpv"></div>';
        renderPdfInto(dataUrlToBytes('data:application/pdf;base64,' + rr.pdf), view.querySelector('#dpv'));
      }).catch(function (e) { btn.disabled = false; btn.textContent = '최종 PDF 보기'; toast('PDF 오류: ' + ((e && (e.message || e)) || 'network')); });
    });
    var dprint = sheet.querySelector('#d_print');
    if (dprint) dprint.addEventListener('click', function () {
      /* v76: 완료 건은 드라이브의 최종 PDF 그대로, 아직이면 미리보기(수신자 화면)를 인쇄 */
      printFinalPdf(c, token, stOf(c) === '완료' ? 'reply' : 'preview');
    });
    var ddl = sheet.querySelector('#d_dl');
    if (ddl) ddl.addEventListener('click', function () { saveFinalPdf(c, token, ddl, 'PDF 다운로드'); });
  });
}
/* v82: 드라이브에 보관된 최종 PDF를 파일로 저장합니다.
   상세 화면 [PDF 다운로드]와 회신 확인 화면 [PDF 저장]이 함께 씁니다. */
function saveFinalPdf(c, token, btn, label) {
  if (!c || !c.pdfUrl) { toast('완료된 문서가 없습니다'); return; }
  if (btn) { btn.disabled = true; btn.textContent = '저장 중…'; }
  function restore() { if (btn) { btn.disabled = false; btn.textContent = label; } }
  api({ action: 'pdf', sid: SID, token: token }).then(function (rr) {
    restore();
    if (!rr || !rr.ok || !rr.pdf) { toast('PDF 오류: ' + ((rr && (rr.error || rr.message)) || 'unknown')); return; }
    var bytes = dataUrlToBytes('data:application/pdf;base64,' + rr.pdf);
    var fname = String(c.type || '문서') + '_' + String(c.name || '') + '_' +
      String(c.done || c.created || '').replace(/[^0-9]/g, '').slice(0, 12) + '.pdf';
    var blob = new Blob([bytes], { type: 'application/pdf' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = fname;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast('PDF를 저장했습니다 · ' + fname);
  }).catch(function (e) { restore(); toast('PDF 오류: ' + ((e && (e.message || e)) || 'network')); });
}
/* v76(2026-12-17, 예찬님 지시): 인쇄 — root 를 주면 그 상자만, 없으면 지금 화면의 문서 페이지만 인쇄합니다.
   숨길 화면 요소는 app.css 의 @media print 규칙이 처리합니다(body.printing 동안).
   root 는 body 의 바로 아래 자식이어야 합니다(그 외 화면은 CSS 가 감춥니다). */
function printCurrent(root) {
  document.body.classList.add('printing');
  if (root && root.classList) root.classList.add('printroot');
  try { window.print(); } catch (e) { }
  setTimeout(function () {
    document.body.classList.remove('printing');
    if (root && root.classList) root.classList.remove('printroot');
  }, 1500);
}
/* v76: 완료 문서는 드라이브에 저장된 최종 PDF 를 그대로 인쇄합니다(서식·직인·서명 그대로).
   아직 완료 PDF 가 없으면 미리보기(수신자 화면)를 열어 인쇄합니다. */
/* v76: 문서 페이지 그림이 다 올라온 뒤에 인쇄합니다(미리 인쇄하면 빈 종이가 나갑니다) */
function waitPagesThenPrint(host) {
  var t0 = Date.now();
  (function tick() {
    var imgs = (host || document).querySelectorAll('.page img.pgimg');
    var ready = imgs.length > 0;
    for (var i = 0; ready && i < imgs.length; i++) {
      if (!imgs[i].complete || !imgs[i].naturalWidth) ready = false;
    }
    if (ready || Date.now() - t0 > 8000) { printCurrent(host); return; }
    setTimeout(tick, 250);
  })();
}
function printFinalPdf(c, token, fallbackMode) {
  if (!c || !c.pdfUrl) { openReadonly(token, fallbackMode || 'preview', true); return; }
  api({ action: 'pdf', sid: SID, token: token }).then(function (rr) {
    if (!rr || !rr.ok || !rr.pdf) { toast('PDF를 불러오지 못했습니다'); return; }
    var host = el('<div class="printsheet" style="position:absolute;left:-9999px;top:0;width:760px"></div>');
    document.body.appendChild(host);
    renderPdfInto(dataUrlToBytes('data:application/pdf;base64,' + rr.pdf), host, function () {
      printCurrent(host);
      setTimeout(function () { host.remove(); }, 4000);
    });
  }).catch(function () { toast('PDF를 불러오지 못했습니다'); });
}
function renderPdfInto(bytes, box, done) {
  pdfjsLib.getDocument({ data: bytes }).promise.then(function (pdf) {
    var i = 1;
    function next() {
      if (i > pdf.numPages) { if (done) done(); return; }
      pdf.getPage(i).then(function (page) {
        var w = Math.min(box.clientWidth, 640);
        var vp = page.getViewport({ scale: w / page.getViewport({ scale: 1 }).width });
        var cv = document.createElement('canvas');
        cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
          box.appendChild(cv); i++; next();
        });
      });
    }
    next();
  });
}

/* ---------------- 시작 ---------------- */
(function boot() {
  app = document.getElementById('app');
  var token = qs('t') || qs('token');
  if (qs('admin') === '1') { embedSetup_(); showAdmin(); return; }
  if (token) { showRecipient(token); return; }
  app.innerHTML = '';
  app.appendChild(el('<header class="top"><div class="tinfo"><div class="t1">가온누리 전자계약</div>' +
    '<div class="t2">관리사님 계약서식 전자서명</div></div></header>'));
  app.appendChild(el('<div class="wrap"><div class="card">' +
    '<h2>링크로 접속해 주세요</h2>' +
    '<p class="muted small">계약 링크는 담당자가 문자·카카오톡으로 보내 드립니다.</p>' +
    '<div style="margin-top:12px"><a class="btn ghost" href="admin.html">관리자 화면 열기</a></div>' +
    '</div></div>'));
})();
