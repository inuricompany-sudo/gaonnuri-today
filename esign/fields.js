/* 관리사님 계약서식(4쪽) + 서비스 종료안내문(5쪽) 원본 필드 좌표 (A4 595x841pt, 좌상단 기준) */
/* 2026-12-07 좌표 보정(예찬님 피드백):
   · 서명란은 (서 명)/(인) 글자 뒤 빈칸에 오도록 오른쪽으로 옮김(p1·p5·p7)
   · 표 칸 안 이름·주민번호는 칸 왼쪽 선에 붙지 않게 안쪽 여백을 두고, 아래 주소와 왼쪽을 맞춤(p4·p6)
   · 보안각서 성명(p2·p3)은 칸 가운데 정렬(ctr)
   · 글자 세로 위치를 인쇄된 라벨(성명·연락처·년월일)의 중심에 맞춤(모든 글자 칸)
   · ctr:true = 칸 안에서 가운데 정렬 */
var CONTRACT_FIELDS = [
  {id:'chk1', t:'check', p:1, x:276, y:523.5, w:22.5, h:22.5, src:'chk1', req:true},
  {id:'chk2', t:'check', p:1, x:279, y:657, w:22.5, h:22.5, src:'chk2', req:true},
  {id:'sig1', t:'sign', p:1, x:346, y:744.6, w:45, h:18, src:'sig1', req:true},
  {id:'sig2', t:'sign', p:2, x:337.5, y:366.8, w:70.5, h:31.5, src:'sig2', req:true},
  {id:'sig3', t:'sign', p:3, x:336.8, y:366.8, w:71.2, h:31.5, src:'sig3', req:true},
  {id:'sig4', t:'sign', p:5, x:481, y:696.3, w:42, h:20, src:'sig4', req:true},
  {id:'sig5', t:'sign', p:7, x:481, y:696.3, w:42, h:20, src:'sig5', req:true},
  {id:'t1', t:'text', p:1, x:330, y:730.9, w:41.2, h:13.5, src:'yy'},
  {id:'t2', t:'text', p:1, x:388.5, y:730.9, w:41.2, h:13.5, src:'mm'},
  {id:'t3', t:'text', p:1, x:453, y:730.9, w:41.2, h:13.5, src:'dd'},
  {id:'t4', t:'text', p:1, x:175, y:745, w:130, h:17.2, src:'name', ctr:true},
  /* v84(2026-12-28): 1쪽 `연락처 :` 칸 — src 가 빠져 있어 관리사 연락처가 1쪽에 찍히지 않았습니다(예찬님 버그 제보) */
  {id:'t5', t:'text', p:1, x:398.2, y:765, w:121.5, h:17.2, src:'phone'},
  {id:'t6', t:'text', p:2, x:262, y:367.7, w:72, h:29.2, src:'name', ctr:true},
  {id:'t7', t:'text', p:2, x:188.2, y:432.6, w:59.2, h:18, src:'yyyy'},
  {id:'t8', t:'text', p:2, x:261.8, y:432.6, w:45.8, h:18, src:'mm'},
  {id:'t9', t:'text', p:2, x:324, y:432.6, w:45.8, h:18, src:'dd'},
  {id:'t10', t:'text', p:3, x:261, y:365.8, w:73, h:33, src:'name', ctr:true},
  {id:'t11', t:'text', p:3, x:189, y:432.2, w:55.5, h:18.8, src:'yyyy'},
  {id:'t12', t:'text', p:3, x:259.5, y:432.2, w:45.8, h:18.8, src:'mm'},
  {id:'t13', t:'text', p:3, x:323.2, y:432.2, w:45.8, h:18.8, src:'dd'},
  {id:'t14', t:'text', p:4, x:229, y:133.3, w:80, h:22.5, src:'name'},
  {id:'t15', t:'text', p:4, x:405, y:133.3, w:115, h:22.5, src:'jumin'},
  {id:'t16', t:'text', p:4, x:229, y:159.1, w:290, h:20.2, src:'address'},
  {id:'t17', t:'text', p:4, x:137.2, y:392.6, w:53.2, h:12, src:'startY'},
  {id:'t18', t:'text', p:4, x:205.5, y:392.6, w:36.8, h:12, src:'startM'},
  {id:'t19', t:'text', p:4, x:255.8, y:392.6, w:36.8, h:12, src:'startD'},
  {id:'t20', t:'text', p:4, x:405, y:392.6, w:36.8, h:12, src:'endM'},
  {id:'t21', t:'text', p:4, x:457.5, y:392.6, w:36.8, h:12, src:'endD'},
  {id:'t22', t:'text', p:4, x:336, y:392.6, w:51.8, h:12, src:'endY'},
  {id:'t23', t:'text', p:5, x:165.8, y:642.1, w:62.2, h:21, src:'yyyy'},
  {id:'t24', t:'text', p:5, x:243, y:642.1, w:49.5, h:21, src:'mm'},
  {id:'t25', t:'text', p:5, x:319.5, y:642.1, w:49.5, h:21, src:'dd'},
  {id:'t26', t:'text', p:5, x:387, y:695.8, w:73, h:21, src:'name'},
  {id:'t27', t:'text', p:5, x:386, y:723.3, w:182, h:21, src:'phone'},
  {id:'t28', t:'text', p:6, x:229, y:134.4, w:80, h:20.2, src:'name'},
  {id:'t29', t:'text', p:6, x:405, y:134.4, w:115, h:20.2, src:'jumin'},
  {id:'t30', t:'text', p:6, x:229, y:159.1, w:290, h:20.2, src:'address'},
  {id:'t31', t:'text', p:6, x:134.2, y:391.9, w:49.5, h:13.5, src:'startY'},
  {id:'t32', t:'text', p:6, x:198.8, y:391.9, w:45.8, h:13.5, src:'startM'},
  {id:'t33', t:'text', p:6, x:255, y:391.9, w:45.8, h:13.5, src:'startD'},
  {id:'t34', t:'text', p:6, x:331.5, y:391.9, w:49.5, h:13.5, src:'endY'},
  {id:'t35', t:'text', p:6, x:395.2, y:391.9, w:45.8, h:13.5, src:'endM'},
  {id:'t36', t:'text', p:6, x:453.8, y:391.9, w:45.8, h:13.5, src:'endD'},
  {id:'t37', t:'text', p:7, x:160.5, y:641, w:66, h:23.2, src:'yyyy'},
  {id:'t38', t:'text', p:7, x:249, y:641, w:46.5, h:23.2, src:'mm'},
  {id:'t39', t:'text', p:7, x:319.5, y:641, w:46.5, h:23.2, src:'dd'},
  {id:'t40', t:'text', p:7, x:387, y:694.7, w:72.5, h:23.2, src:'name'},
  {id:'t41', t:'text', p:7, x:386, y:722.2, w:188, h:23.2, src:'phone'}
];

/* 서비스 종료안내모니터링(03) 5쪽 — 수신자(산모)가 서명 1곳 + 모니터링 13문항을 작성
   · radio: bx/bw/bh = 원본 PDF의 □ 네모 칸 실측(51.38, 7.75×7.62pt), rows = 각 네모 칸의 세로 중심 y */
var CLOSE_FIELDS = [
  {id:'c_endY', t:'text', p:1, x:323.25, y:209.25, w:54.75, h:18.75, src:'p:endY', padr:1.0},
  {id:'c_endM', t:'text', p:1, x:399.75, y:210, w:54, h:18.75, src:'p:endM', padr:5.05},
  {id:'c_endD', t:'text', p:1, x:470.25, y:210, w:44.25, h:17.25, src:'p:endD', padr:10.5},
  {id:'c_user', t:'text', p:1, x:181.5, y:277.5, w:111, h:31.5, src:'p:user'},
  {id:'c_worker', t:'text', p:1, x:419.25, y:277.5, w:109.5, h:32.25, src:'p:worker'},
  {id:'c_voucher', t:'text', p:1, x:181.5, y:311.25, w:110.25, h:31.5, src:'p:voucher'},
  {id:'c_term', t:'text', p:1, x:419.25, y:310.5, w:109.5, h:31.5, src:'p:term'},
  {id:'c_name', t:'text', p:1, x:150.75, y:443.25, w:253.5, h:31.5, src:'p:user'},
  {id:'c_beforePeriod', t:'text', p:1, x:232.5, y:475.5, w:291, h:25.5, src:'p:beforePeriod'},
  {id:'c_beforeWorker', t:'text', p:1, x:232.5, y:506.25, w:290.25, h:25.5, src:'p:beforeWorker'},
  {id:'c_afterPeriod', t:'text', p:1, x:232.5, y:540.75, w:290.25, h:25.5, src:'p:afterPeriod'},
  {id:'c_afterWorker', t:'text', p:1, x:232.5, y:572.25, w:288.75, h:25.5, src:'p:afterWorker'},
  {id:'c_applyY', t:'text', p:1, x:170.25, y:704.25, w:54.75, h:18.75, src:'p:applyY', padr:13.3},
  {id:'c_applyM', t:'text', p:1, x:231, y:704.25, w:54, h:18.75, src:'p:applyM', padr:11.0},
  {id:'c_applyD', t:'text', p:1, x:294, y:704.25, w:44.25, h:17.25, src:'p:applyD', padr:8.95},
  {id:'sig1', t:'sign', p:1, x:351.75, y:644.25, w:112.5, h:45.0, src:'sig1', req:true},
  {id:'c_user3', t:'text', p:3, x:182.25, y:112.5, w:101.25, h:18.75, src:'p:user'},
  {id:'c_worker3', t:'text', p:3, x:333, y:112.5, w:98.25, h:18.75, src:'p:worker'},
  {id:'chk2', t:'radio', p:3, x:44, y:226.31, w:300, h:95.88, bx:51.38, bw:7.75, bh:7.62, rows:[234.31, 250.19, 266.31, 282.19, 298.19, 314.19], req:true},
  {id:'chk1', t:'radio', p:3, x:44, y:370.06, w:300, h:96.00, bx:51.38, bw:7.75, bh:7.62, rows:[378.06, 394.06, 410.06, 426.06, 441.94, 458.06], req:true},
  {id:'chk10', t:'radio', p:3, x:44, y:513.94, w:300, h:79.87, bx:51.38, bw:7.75, bh:7.62, rows:[521.94, 537.94, 553.94, 569.94, 585.81], req:true},
  {id:'chk5', t:'radio', p:3, x:44, y:657.81, w:300, h:79.88, bx:51.38, bw:7.75, bh:7.62, rows:[665.81, 681.69, 697.81, 713.69, 729.69], req:true},
  {id:'chk11', t:'radio', p:4, x:44, y:103.69, w:300, h:79.87, bx:51.38, bw:7.75, bh:7.62, rows:[111.69, 127.56, 143.56, 159.56, 175.56], req:true},
  {id:'chk7', t:'radio', p:4, x:44, y:225.44, w:300, h:80.00, bx:51.38, bw:7.75, bh:7.62, rows:[233.44, 249.44, 265.44, 281.31, 297.44], req:true},
  {id:'chk3', t:'radio', p:4, x:44, y:347.31, w:300, h:79.88, bx:51.38, bw:7.75, bh:7.62, rows:[355.31, 371.31, 387.31, 403.31, 419.19], req:true},
  {id:'chk6', t:'radio', p:4, x:44, y:469.19, w:300, h:79.87, bx:51.38, bw:7.75, bh:7.62, rows:[477.19, 493.19, 509.06, 525.19, 541.06], req:true},
  {id:'chk9', t:'radio', p:4, x:44, y:591.06, w:300, h:80.00, bx:51.38, bw:7.75, bh:7.62, rows:[599.06, 615.06, 631.06, 646.94, 663.06], req:true},
  {id:'chk8', t:'radio', p:4, x:44, y:712.94, w:300, h:79.87, bx:51.38, bw:7.75, bh:7.62, rows:[720.94, 736.81, 752.94, 768.81, 784.81], req:true},
  {id:'chk4', t:'radio', p:5, x:44, y:109.69, w:300, h:79.87, bx:51.38, bw:7.75, bh:7.62, rows:[117.69, 133.56, 149.56, 165.56, 181.56], req:true},
  {id:'chk12', t:'radio', p:5, x:44, y:237.44, w:300, h:80.00, bx:51.38, bw:7.75, bh:7.62, rows:[245.44, 261.44, 277.44, 293.31, 309.44], req:true},
  {id:'chk13', t:'radio', p:5, x:44, y:365.31, w:300, h:79.88, bx:51.38, bw:7.75, bh:7.62, rows:[373.31, 389.19, 405.31, 421.31, 437.19], req:true},
  {id:'c_opinion', t:'area', p:5, x:56.25, y:549.75, w:471.75, h:254.25}
];

var FIELDS = CONTRACT_FIELDS;
var CLOSE_PAGES = [1, 2, 3, 4, 5];

/* ────────────────────────────────────────────────────────────────
   산모계약서 — 이폼사인 `(논산지사) 가온누리 계약서 (안내문)` 7쪽 그대로
   · 원본: 가온누리안내문(1) · 업무계획표(2) · 산후도우미이용계약서(3~5) · 계약금산출(6) · 본인부담영수증(7)
   · 수신자(산모) 작성: 3쪽 동의 4항목(sc1~sc4) + 서명 3곳(sig1~sig3)
     나머지 칸은 발송인이 미리 채우는 칸이라 읽기 전용으로 표시합니다
     (좌표는 이폼사인 양식 원본 spec.json의 pt 값 그대로)
   ──────────────────────────────────────────────────────────────── */
var SANMO_FIELDS = [
  /* 3쪽 · 개인정보 수집·이용 및 제3자 제공 동의서 */
  {id:'sc1', t:'check', p:3, x:293.25, y:590.25, w:22.5, h:22.5, req:true},
  {id:'sc2', t:'check', p:3, x:293.25, y:605.25, w:22.5, h:22.5, req:true},
  {id:'sc3', t:'check', p:3, x:293.25, y:621.75, w:22.5, h:22.5, req:true},
  {id:'sc4', t:'check', p:3, x:293.25, y:637.5, w:22.5, h:22.5, req:true},
  {id:'s_applicant', t:'text', p:3, x:273.75, y:804, w:124.5, h:15.75, src:'name'},
  {id:'sd_y', t:'text', p:3, x:279, y:779.25, w:59.25, h:17.25, src:'yyyy'},
  {id:'sd_m', t:'text', p:3, x:343.5, y:779.25, w:59.25, h:17.25, src:'mm'},
  {id:'sd_d', t:'text', p:3, x:405.75, y:779.25, w:59.25, h:17.25, src:'dd'},
  {id:'sig1', t:'sign', p:3, x:447.75, y:795.75, w:39.75, h:23.25, src:'sig1', req:true},

  /* 4쪽 · 산모·신생아 건강관리 서비스 이용계약서 (1쪽) */
  {id:'k_name', t:'text', p:4, x:147.75, y:153, w:77.25, h:18.75, src:'name'},
  {id:'k_birth', t:'text', p:4, x:282, y:153, w:85.5, h:19.5, src:'birth'},
  {id:'k_phone', t:'text', p:4, x:409.5, y:153, w:123, h:19.5, src:'phone'},
  {id:'k_addr', t:'text', p:4, x:192.75, y:174, w:337.5, h:23.25, src:'address'},
  {id:'k_sy', t:'text', p:4, x:122.25, y:459, w:42.75, h:17.25, src:'startY'},
  {id:'k_sm', t:'text', p:4, x:180.75, y:459, w:33, h:17.25, src:'startM'},
  {id:'k_sd', t:'text', p:4, x:231, y:459, w:30.75, h:17.25, src:'startD'},
  {id:'k_ey', t:'text', p:4, x:298.5, y:457.5, w:38.25, h:17.25, src:'endY'},
  {id:'k_em', t:'text', p:4, x:354.75, y:458.25, w:38.25, h:17.25, src:'endM'},
  {id:'k_ed', t:'text', p:4, x:408, y:458.25, w:38.25, h:17.25, src:'endD'},
  {id:'k_days', t:'text', p:4, x:465, y:458.25, w:38.25, h:17.25, src:'p:days'},
  {id:'k_total', t:'text', p:4, x:141.75, y:480, w:80.25, h:17.25, src:'p:total'},
  {id:'k_gov', t:'text', p:4, x:302.25, y:480.75, w:74.25, h:17.25, src:'p:gov'},
  {id:'k_self', t:'text', p:4, x:450.75, y:480.75, w:72.75, h:17.25, src:'p:self'},
  {id:'k_w1', t:'text', p:4, x:217.5, y:612, w:118.5, h:17.25, src:'p:worker'},
  {id:'k_wp1', t:'text', p:4, x:387.75, y:612, w:132.75, h:17.25, src:'p:workerPhone'},
  {id:'k_w2', t:'text', p:4, x:216.75, y:634.5, w:118.5, h:17.25, src:'p:worker2'},
  {id:'k_wp2', t:'text', p:4, x:387, y:635.25, w:132.75, h:17.25, src:'p:workerPhone2'},

  /* 5쪽 · 이용계약서 (2쪽) — 계약당사자 서명 */
  {id:'c_sname', t:'text', p:5, x:230.25, y:727.5, w:105, h:24.75, src:'name'},
  {id:'c_sy', t:'text', p:5, x:217.5, y:704.25, w:49.5, h:15, src:'yyyy'},
  {id:'c_sm', t:'text', p:5, x:282.75, y:704.25, w:49.5, h:15, src:'mm'},
  {id:'c_sd', t:'text', p:5, x:343.5, y:703.5, w:49.5, h:15, src:'dd'},
  {id:'sig2', t:'sign', p:5, x:357, y:723, w:63.75, h:33, src:'sig1', req:true},
  /* 5쪽 제6조 — `산모님의 1일 환급 금액은 (          ) 입니다`
     · 이폼사인 원본 spec.json `텍스트 21`(p5, x:297, y:389.25, w:93, h:14.25) 이식
     · 값은 표준 본인부담금 ÷ 서비스 일수(원 미만 버림) — calc:refund */
  {id:'c_refund', t:'text', p:5, x:297, y:389.25, w:93, h:14.25, src:'calc:refund', ctr:true},

  /* 6쪽 · 계약금액 산출내역 — 이폼사인 `(서식4)계약금산출원본(26년)` 14칸 그대로
     · ➀ 표: 합계/정부지원/본인부담 × (합계·표준서비스·부가서비스) + 부가서비스 내용
     · ➁ 표준 서비스: 총 가격·본인부담금 × (기준·자율)
     · 값은 계약의 총액·정부지원·본인부담·추가(부가)금에서 자동 계산합니다(calc:)
       — 이폼사인처럼 부가서비스가 없으면 '해당없음', 있으면 금액을 표준/합계에 나눠 적습니다 */
  {id:'g_user', t:'text', p:6, x:328.5, y:96.75, w:103.5, h:24, src:'name'},
  {id:'g_tot_sum', t:'text', p:6, x:174, y:211.5, w:69, h:18, src:'calc:tot_sum'},
  {id:'g_tot_std', t:'text', p:6, x:257.25, y:213, w:69, h:18, src:'calc:tot_std'},
  {id:'g_tot_add', t:'text', p:6, x:341.25, y:212.25, w:69, h:18, src:'calc:tot_add'},
  {id:'g_gov_sum', t:'text', p:6, x:174, y:237, w:69, h:18, src:'calc:gov_sum'},
  {id:'g_gov_std', t:'text', p:6, x:257.25, y:235.5, w:69, h:18, src:'calc:gov_std'},
  {id:'g_self_sum', t:'text', p:6, x:174, y:260.25, w:69, h:18, src:'calc:self_sum'},
  {id:'g_self_std', t:'text', p:6, x:257.25, y:259.5, w:69, h:18, src:'calc:self_std'},
  {id:'g_self_add', t:'text', p:6, x:341.25, y:259.5, w:69, h:18, src:'calc:self_add'},
  {id:'g_addmemo', t:'text', p:6, x:204, y:291.75, w:254.25, h:30, src:'calc:addmemo'},
  {id:'g_price_std', t:'text', p:6, x:301.5, y:389.25, w:85.5, h:21, src:'calc:price_std'},
  {id:'g_price_auto', t:'text', p:6, x:406.5, y:388.5, w:85.5, h:21, src:'calc:price_auto'},
  {id:'g_selfp_std', t:'text', p:6, x:301.5, y:417.75, w:86.25, h:21, src:'calc:selfp_std'},
  {id:'g_selfp_auto', t:'text', p:6, x:406.5, y:417.75, w:86.25, h:21, src:'calc:selfp_auto'},

  /* 7쪽 · 본인부담 영수증 — 거래번호·기간·이름·금액·수령일 + 서명 */
  /* 거래번호: 이폼사인 원본 spec.json `텍스트 40`(p7, x:118.5, y:208.5, w:237.75, h:30)
     · 작성규칙: 서비스시작일(YYYYMMDD)-순번, 같은 날 여러 건이면 -1부터 순서대로 (예 20261211-1) */
  {id:'r_txn', t:'text', p:7, x:118.5, y:208.5, w:237.75, h:30, src:'p:txn'},
  {id:'r_sy', t:'text', p:7, x:126, y:254.25, w:42.75, h:20.25, src:'startY'},
  {id:'r_sm', t:'text', p:7, x:182.25, y:254.25, w:38.25, h:20.25, src:'startM'},
  {id:'r_sd', t:'text', p:7, x:231.75, y:255, w:35.25, h:20.25, src:'startD'},
  {id:'r_ey', t:'text', p:7, x:303.75, y:255, w:33, h:20.25, src:'endY'},
  {id:'r_em', t:'text', p:7, x:349.5, y:255, w:33, h:20.25, src:'endM'},
  {id:'r_ed', t:'text', p:7, x:393.75, y:255, w:33.75, h:20.25, src:'endD'},
  {id:'r_days', t:'text', p:7, x:450.75, y:255, w:31.5, h:20.25, src:'p:days'},
  {id:'r_user', t:'text', p:7, x:228, y:336, w:157.5, h:30, src:'name'},
  {id:'r_total', t:'text', p:7, x:378.75, y:381.75, w:126.75, h:30, src:'p:total'},
  {id:'r_gov', t:'text', p:7, x:378.75, y:423, w:126.75, h:30, src:'p:gov'},
  {id:'r_self', t:'text', p:7, x:378.75, y:464.25, w:126.75, h:30, src:'p:self'},
  {id:'r_pay', t:'text', p:7, x:193.5, y:527.25, w:87, h:30, src:'p:self'},
  {id:'r_py', t:'text', p:7, x:310.5, y:527.25, w:55.5, h:30, src:'yyyy'},
  {id:'r_pm', t:'text', p:7, x:378, y:526.5, w:45, h:30, src:'mm'},
  {id:'r_pd', t:'text', p:7, x:435.75, y:526.5, w:45, h:30, src:'dd'},
  {id:'r_ry', t:'text', p:7, x:144.75, y:611.25, w:68.25, h:30, src:'yyyy'},
  {id:'r_rm', t:'text', p:7, x:239.25, y:611.25, w:51.75, h:30, src:'mm'},
  {id:'r_rd', t:'text', p:7, x:319.5, y:611.25, w:51.75, h:30, src:'dd'},
  {id:'sig3', t:'sign', p:7, x:433.5, y:329.25, w:74.25, h:45, src:'sig1', req:true}
];
var SANMO_PAGES = [1, 2, 3, 4, 5, 6, 7];

/* ────────────────────────────────────────────────────────────────
   산모계약서 — 계룡 서식 (이폼사인 `가온누리산후도우미이용계약서` 7쪽 그대로)
   · 바탕 문서: sanmo_gyeryong.pdf (4쪽 제공기관 = 가온누리산후도우미(계룡 지사장 :이 나 연),
     충남 계룡시 서금암3길 16-3 1층 101호, 042 - 841 - 2777)
   · 논산 서식(sanmo.pdf)과 본문·조항이 달라 칸 자리가 다릅니다 — 2쪽(지역사회 연계: 보건소 3곳),
     4쪽(제2조 계약의 변경), 5쪽(제6조 중도 해지 환급), 7쪽(영수증 서식)이 다릅니다
   · 좌표는 이폼사인 계룡 양식 원본 spec.json 의 pt 값 그대로입니다 (필드 이름은 논산 서식과 같은 id 로 맞춤)
   ──────────────────────────────────────────────────────────────── */
var SANMO_FIELDS_GY = [
  {id:'sc1', t:'check', p:3, x:291.75, y:591, w:22.5, h:22.5, req:true},
  {id:'sc2', t:'check', p:3, x:291.75, y:606.75, w:22.5, h:22.5, req:true},
  {id:'sc3', t:'check', p:3, x:291.75, y:622.5, w:22.5, h:22.5, req:true},
  {id:'sc4', t:'check', p:3, x:291.75, y:637.5, w:22.5, h:22.5, req:true},
  {id:'s_applicant', t:'text', p:3, x:273, y:801.75, w:135.75, h:18.75, src:'name'},
  {id:'sd_y', t:'text', p:3, x:274.5, y:777.75, w:55.5, h:19.5, src:'yyyy'},
  {id:'sd_m', t:'text', p:3, x:342, y:777.75, w:46.5, h:19.5, src:'mm'},
  {id:'sd_d', t:'text', p:3, x:403.5, y:777.75, w:46.5, h:19.5, src:'dd'},
  {id:'sig1', t:'sign', p:3, x:441, y:797.25, w:67.5, h:25.5, src:'sig1', req:true},
  {id:'k_name', t:'text', p:4, x:153, y:141.75, w:74.25, h:21.75, src:'name'},
  {id:'k_birth', t:'text', p:4, x:285, y:140.25, w:74.25, h:21.75, src:'birth'},
  {id:'k_phone', t:'text', p:4, x:410.25, y:140.25, w:126, h:21.75, src:'phone'},
  {id:'k_addr', t:'text', p:4, x:195, y:162.75, w:340.5, h:21.75, src:'address'},
  {id:'k_sy', t:'text', p:4, x:123, y:457.5, w:48, h:19.5, src:'startY'},
  {id:'k_sm', t:'text', p:4, x:181.5, y:456.75, w:37.5, h:19.5, src:'startM'},
  {id:'k_sd', t:'text', p:4, x:229.5, y:456.75, w:37.5, h:19.5, src:'startD'},
  {id:'k_ey', t:'text', p:4, x:300.75, y:457.5, w:48, h:19.5, src:'endY'},
  {id:'k_em', t:'text', p:4, x:359.25, y:457.5, w:37.5, h:19.5, src:'endM'},
  {id:'k_ed', t:'text', p:4, x:409.5, y:457.5, w:37.5, h:19.5, src:'endD'},
  {id:'k_days', t:'text', p:4, x:471, y:457.5, w:37.5, h:19.5, src:'p:days'},
  {id:'k_total', t:'text', p:4, x:139.5, y:480, w:85.5, h:19.5, src:'p:total'},
  {id:'k_gov', t:'text', p:4, x:299.25, y:480, w:74.25, h:19.5, src:'p:gov'},
  {id:'k_self', t:'text', p:4, x:449.25, y:480, w:74.25, h:19.5, src:'p:self'},
  {id:'k_w1', t:'text', p:4, x:212.25, y:589.5, w:126, h:19.5, src:'p:worker'},
  {id:'k_wp1', t:'text', p:4, x:385.5, y:589.5, w:182.25, h:19.5, src:'p:workerPhone'},
  {id:'k_w2', t:'text', p:4, x:212.25, y:613.5, w:126, h:19.5, src:'p:worker2'},
  {id:'k_wp2', t:'text', p:4, x:385.5, y:614.25, w:182.25, h:19.5, src:'p:workerPhone2'},
  {id:'c_sname', t:'text', p:5, x:233.25, y:718.5, w:99.75, h:19.5, src:'name'},
  {id:'c_sy', t:'text', p:5, x:210.75, y:689.25, w:48.75, h:19.5, src:'yyyy'},
  {id:'c_sm', t:'text', p:5, x:273.75, y:690, w:48.75, h:19.5, src:'mm'},
  {id:'c_sd', t:'text', p:5, x:334.5, y:689.25, w:48.75, h:19.5, src:'dd'},
  {id:'sig2', t:'sign', p:5, x:349.5, y:711.75, w:60, h:25.5, src:'sig1', req:true},
  {id:'c_refund', t:'text', p:5, x:300.75, y:360.75, w:88.5, h:19.5, src:'calc:refund', ctr:true},
  {id:'g_user', t:'text', p:6, x:328.5, y:98.25, w:99.75, h:19.5, src:'name'},
  {id:'g_tot_sum', t:'text', p:6, x:174, y:210.75, w:64.5, h:19.5, src:'calc:tot_sum'},
  {id:'g_tot_std', t:'text', p:6, x:259.5, y:211.5, w:64.5, h:19.5, src:'calc:tot_std'},
  {id:'g_tot_add', t:'text', p:6, x:343.5, y:211.5, w:64.5, h:19.5, src:'calc:tot_add'},
  {id:'g_gov_sum', t:'text', p:6, x:174, y:235.5, w:64.5, h:19.5, src:'calc:gov_sum'},
  {id:'g_gov_std', t:'text', p:6, x:259.5, y:235.5, w:64.5, h:19.5, src:'calc:gov_std'},
  {id:'g_self_sum', t:'text', p:6, x:173.25, y:258.75, w:64.5, h:19.5, src:'calc:self_sum'},
  {id:'g_self_std', t:'text', p:6, x:258.75, y:259.5, w:64.5, h:19.5, src:'calc:self_std'},
  {id:'g_self_add', t:'text', p:6, x:345, y:258.75, w:64.5, h:19.5, src:'calc:self_add'},
  {id:'g_addmemo', t:'text', p:6, x:204.75, y:297, w:254.25, h:19.5, src:'calc:addmemo'},
  {id:'g_price_std', t:'text', p:6, x:304.5, y:389.25, w:74.25, h:19.5, src:'calc:price_std'},
  {id:'g_price_auto', t:'text', p:6, x:412.5, y:390, w:74.25, h:19.5, src:'calc:price_auto'},
  {id:'g_selfp_std', t:'text', p:6, x:304.5, y:417.75, w:74.25, h:19.5, src:'calc:selfp_std'},
  {id:'g_selfp_auto', t:'text', p:6, x:412.5, y:418.5, w:74.25, h:19.5, src:'calc:selfp_auto'},
  {id:'r_txn', t:'text', p:7, x:117.75, y:213, w:256.5, h:19.5, src:'p:txn'},
  {id:'r_sy', t:'text', p:7, x:134.25, y:255, w:40.5, h:19.5, src:'startY'},
  {id:'r_sm', t:'text', p:7, x:187.5, y:255, w:40.5, h:19.5, src:'startM'},
  {id:'r_sd', t:'text', p:7, x:235.5, y:255, w:36, h:19.5, src:'startD'},
  {id:'r_ey', t:'text', p:7, x:309.75, y:254.25, w:43.5, h:19.5, src:'endY'},
  {id:'r_em', t:'text', p:7, x:365.25, y:254.25, w:36, h:19.5, src:'endM'},
  {id:'r_ed', t:'text', p:7, x:412.5, y:254.25, w:31.5, h:19.5, src:'endD'},
  {id:'r_days', t:'text', p:7, x:465.75, y:255, w:34.5, h:19.5, src:'p:days'},
  {id:'r_user', t:'text', p:7, x:225, y:339.75, w:162.75, h:24, src:'name'},
  {id:'r_total', t:'text', p:7, x:378.75, y:387, w:123.75, h:19.5, src:'p:total'},
  {id:'r_gov', t:'text', p:7, x:379.5, y:427.5, w:122.25, h:19.5, src:'p:gov'},
  {id:'r_self', t:'text', p:7, x:380.25, y:470.25, w:120, h:19.5, src:'p:self'},
  {id:'r_pay', t:'text', p:7, x:195.75, y:533.25, w:88.5, h:19.5, src:'p:self'},
  {id:'r_py', t:'text', p:7, x:310.5, y:533.25, w:53.25, h:19.5, src:'yyyy'},
  {id:'r_pm', t:'text', p:7, x:382.5, y:532.5, w:35.25, h:19.5, src:'mm'},
  {id:'r_pd', t:'text', p:7, x:437.25, y:532.5, w:36.75, h:19.5, src:'dd'},
  {id:'r_ry', t:'text', p:7, x:161.25, y:615, w:57, h:19.5, src:'yyyy'},
  {id:'r_rm', t:'text', p:7, x:244.5, y:615, w:50.25, h:19.5, src:'mm'},
  {id:'r_rd', t:'text', p:7, x:321, y:615, w:50.25, h:19.5, src:'dd'},
  {id:'sig3', t:'sign', p:7, x:439.5, y:331.5, w:62.25, h:39.75, src:'sig1', req:true},
];

/* 지사별 산모계약서 필드 — 계룡만 서식이 달라 따로 둡니다(논산·세종은 지금까지 쓰던 필드 그대로) */
function sanmoFieldsFor(branch) {
  return String(branch || '') === '계룡' ? SANMO_FIELDS_GY : SANMO_FIELDS;
}

/* ────────────────────────────────────────────────────────────────
   관리사님 계약서식 (세종봄다움) — 이폼사인 `관리사계약서식(세종봄다움)` 4쪽 그대로
   · 원본: 개인정보이용동의서(세종봄다움) · 업무 위탁 계약서(세종 봄다움) 2쪽 · 보안각서-봄다움산후도우미(세종)
   · 수신자(관리사) 작성: 1쪽 동의 체크 2곳 + 서명(신청인) 1곳, 3쪽 수임인 인 서명, 4쪽 보안각서 날인
     나머지 칸(성명·주민번호·주소·계약기간·작성일·연락처)은 발송인이 미리 채웁니다
   · 좌표는 원본 PDF 실측값(pt, A4 595×841)입니다
   ──────────────────────────────────────────────────────────────── */
var SEJONG_FIELDS = [
  /* 1쪽 · 개인정보 수집·이용 및 제3자 제공 동의서 */
  {id:'chk1', t:'check', p:1, x:276.5, y:530.0, w:12, h:12, req:true},
  {id:'chk2', t:'check', p:1, x:281.5, y:663.5, w:12, h:12, req:true},
  {id:'t1', t:'text', p:1, x:292.5, y:730.5, w:55, h:11.5, src:'yyyy'},
  {id:'t2', t:'text', p:1, x:362.5, y:730.5, w:39, h:11.5, src:'mm'},
  {id:'t3', t:'text', p:1, x:417.2, y:730.5, w:39, h:11.5, src:'dd'},
  {id:'t4', t:'text', p:1, x:172, y:746, w:142, h:14, src:'name'},
  {id:'sig1', t:'sign', p:1, x:349, y:744.5, w:64, h:17, src:'sig1', req:true},
  {id:'t5', t:'text', p:1, x:399.5, y:766.5, w:146, h:14, src:'phone'},

  /* 2쪽 · 업무 위탁 계약서 (수임인 인적사항·계약기간) */
  {id:'t6', t:'text', p:2, x:196, y:183.5, w:140, h:13, src:'name'},
  {id:'t7', t:'text', p:2, x:400, y:183.5, w:112, h:13, src:'jumin'},
  {id:'t8', t:'text', p:2, x:196, y:205.5, w:316, h:13, src:'address'},
  {id:'t9', t:'text', p:2, x:137, y:421.5, w:43, h:11, src:'startY'},
  {id:'t10', t:'text', p:2, x:190, y:421.5, w:39, h:11, src:'startM'},
  {id:'t11', t:'text', p:2, x:239, y:421.5, w:39, h:11, src:'startD'},
  {id:'t12', t:'text', p:2, x:288, y:421.5, w:58, h:11, src:'endY'},
  {id:'t13', t:'text', p:2, x:357, y:421.5, w:38, h:11, src:'endM'},
  {id:'t14', t:'text', p:2, x:405.5, y:421.5, w:39, h:11, src:'endD'},

  /* 3쪽 · 업무 위탁 계약서 (서명·날인) */
  {id:'t15', t:'text', p:3, x:187.5, y:660, w:46, h:11, src:'yyyy'},
  {id:'t16', t:'text', p:3, x:244.5, y:660, w:52, h:11, src:'mm'},
  {id:'t17', t:'text', p:3, x:306.5, y:660, w:43, h:11, src:'dd'},
  {id:'sig2', t:'sign', p:3, x:420, y:700, w:60, h:22, src:'sig1', req:true},
  {id:'t18', t:'text', p:3, x:343.5, y:702, w:75, h:13, src:'name'},
  {id:'t19', t:'text', p:3, x:343.5, y:731, w:196, h:13, src:'phone'},

  /* 4쪽 · 보안각서 (성명·날인·작성일) */
  {id:'t20', t:'text', p:4, x:262, y:410, w:68, h:16, src:'name'},
  {id:'sig3', t:'sign', p:4, x:336, y:406, w:74, h:32, src:'sig1', req:true},
  {id:'t21', t:'text', p:4, x:242, y:459, w:51, h:12, src:'yyyy'},
  {id:'t22', t:'text', p:4, x:306, y:459, w:52, h:12, src:'mm'},
  {id:'t23', t:'text', p:4, x:371, y:459, w:49, h:12, src:'dd'}
];
var SEJONG_PAGES = [1, 2, 3, 4];
