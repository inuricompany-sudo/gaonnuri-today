// ④ 메시지 삭제 + ⑤ 10분 무응답 판정(표시용) + ⑥ 글 없는 ack 검증
// 자동 재멘션은 2026-12-16 이예찬 지시로 제외 — 관련 함수가 없는지도 확인한다
// 백엔드: Code.gs 패치를 v22 사본에 적용한 파일을 Apps Script 스텁으로 실행
// 프론트: index.html의 roomOverdueInfo와 삭제 메뉴 연결 확인
const fs = require('fs'), path = require('path'), vm = require('vm');
let fail = 0;
const eq = (name, got, exp) => { const ok = JSON.stringify(got) === JSON.stringify(exp); if (!ok) fail++; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(got), 'expected', JSON.stringify(exp)); };
const ok = (name, cond) => { if (!cond) fail++; console.log(cond ? 'PASS' : 'FAIL', name); };

/* ---------- 백엔드 ---------- */
const props = {};
const sandbox = {
  console,
  PropertiesService: { getScriptProperties: () => ({
    getProperty: k => (k in props ? props[k] : null),
    setProperty: (k, v) => { props[k] = v; },
    deleteProperty: k => { delete props[k]; },
    getProperties: () => ({ ...props }),
  }) },
  CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {}, removeAll: () => {}, getAll: () => ({}) }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
  SpreadsheetApp: {}, DriveApp: {}, Utilities: {}, Session: {}, ScriptApp: {},
  ContentService: { createTextOutput: t => ({ setMimeType: () => t, getContent: () => t }), MimeType: { JSON: 'json' } },
};
// Code.gs 본체가 제공하는 헬퍼 스텁 (패치 스니펫만으로 검증)
sandbox.num_ = v => { const n = Number(v); return isNaN(n) ? 0 : n; };
sandbox.str_ = v => (v === null || v === undefined ? '' : String(v));
sandbox.bool_ = v => v === true || v === 'true';
sandbox.uid_ = p => p + 'test' + Math.random().toString(36).slice(2, 6);
sandbox.json_ = o => o;
sandbox.MSG_TAIL_ROWS = 800;
vm.createContext(sandbox);
const backendCandidates = [
  path.join(__dirname, '..', 'work', 'backend', 'Code.gs.patch.js'),
  path.join(__dirname, '..', 'backend', 'Code.gs.patch.js'),
];
const codePath = backendCandidates.find(f => fs.existsSync(f));
vm.runInContext(fs.readFileSync(codePath, 'utf8'), sandbox);
const B = sandbox;
const MIN = 60000, NOW = 1800000000000;

// 무응답 판정: 호출 후 응답 없음 11분 → overdue
let ov = B.computeOverdueByRoom_([], NOW, [
  { id: 'p1', room_id: 'ai-messenger', target_ai: '뮤즈', created_at: NOW - 11 * MIN, summary: '작업 지시' },
]);
eq('no-reply 11m overdue ais', ov['ai-messenger'].ais, ['뮤즈']);
eq('no-reply since = ping time', ov['ai-messenger'].since, NOW - 11 * MIN);

// 호출 후 9분 → 아직 아님
ov = B.computeOverdueByRoom_([], NOW, [
  { id: 'p1', room_id: 'ai-messenger', target_ai: '뮤즈', created_at: NOW - 9 * MIN, summary: '' },
]);
eq('9m not overdue', ov, {});

// 착수 보고 후 11분 침묵 → 착수 시각부터 계산해 overdue
ov = B.computeOverdueByRoom_(
  [{ room_id: 'ai-messenger', author: '뮤즈', ts: NOW - 11 * MIN }], NOW,
  [{ id: 'p1', room_id: 'ai-messenger', target_ai: '뮤즈', created_at: NOW - 30 * MIN, summary: '' }]);
eq('silence after start-report overdue', ov['ai-messenger'].since, NOW - 11 * MIN);

// 착수 보고가 5분 전 → 아직 아님
ov = B.computeOverdueByRoom_(
  [{ room_id: 'ai-messenger', author: '뮤즈', ts: NOW - 5 * MIN }], NOW,
  [{ id: 'p1', room_id: 'ai-messenger', target_ai: '뮤즈', created_at: NOW - 30 * MIN, summary: '' }]);
eq('recent reply not overdue', ov, {});

// 응답 뒤 새 호출이 3분 전 → 새 호출부터 다시 셈
ov = B.computeOverdueByRoom_(
  [{ room_id: 'ai-messenger', author: '뮤즈', ts: NOW - 20 * MIN }], NOW,
  [{ id: 'p1', room_id: 'ai-messenger', target_ai: '뮤즈', created_at: NOW - 30 * MIN, summary: '' },
   { id: 'p2', room_id: 'ai-messenger', target_ai: '뮤즈', created_at: NOW - 3 * MIN, summary: '' }]);
eq('new ping after reply resets clock', ov, {});

// 자동 재멘션 제외 확인: 재호출 발행 경로가 패치에 없어야 한다
eq('no overdue_check handler', typeof B.checkOverdueAndRemention_, 'undefined');
eq('no polling remention hook', typeof B.maybeAutoRemention_, 'undefined');
eq('no overdue trigger installer', typeof B.installOverdueTrigger, 'undefined');
eq('no remention state helpers', [typeof B.rementionState_, typeof B.saveRementionState_, typeof B.pruneRementionStates_],
  ['undefined', 'undefined', 'undefined']);
const patchSrc = fs.readFileSync(codePath, 'utf8');
ok('patch has no remention message', !patchSrc.includes('[자동 재호출]'));
ok('patch keeps delete+ack handlers', patchSrc.includes('handleDeleteMessage_') && patchSrc.includes('handleAck_'));
ov = B.computeOverdueByRoom_([], NOW, [
  { id: 'p1', room_id: 'ai-messenger', target_ai: '뮤즈', created_at: NOW - 11 * MIN, summary: '' },
]);
eq('overdue info has no remention_count', 'remention_count' in ov['ai-messenger'], false);

// 메시지 삭제: 본인만, confirm 필수, messages+pings 함께 삭제
const deletedFrom = [];
B.json_ = o => o;
B.readObjectsTail_ = () => [
  { id: 'm1', room_id: 'ai-messenger', author: '이예찬', ts: NOW },
  { id: 'm2', room_id: 'ai-messenger', author: '뮤즈', ts: NOW },
];
B.readObjects_ = () => [];
B.deleteRowsWhere_ = (name, pred) => { deletedFrom.push(name); return 1; };
eq('delete requires confirm', B.handleDeleteMessage_({ message_id: 'm1', author: '이예찬' }).error, 'confirm_required');
eq('delete others message blocked', B.handleDeleteMessage_({ message_id: 'm2', author: '이예찬', confirm: true }).error, 'not_author');
eq('delete missing message', B.handleDeleteMessage_({ message_id: 'mx', author: '이예찬', confirm: true }).error, 'message_not_found:mx');
const del = B.handleDeleteMessage_({ message_id: 'm1', author: '이예찬', room_id: 'ai-messenger', confirm: true });
eq('delete own message ok', [del.ok, del.deleted], [true, { messages: 1, pings: 1 }]);
eq('delete touches messages+pings', deletedFrom, ['messages', 'pings']);

// 글 없는 ack: ack_ids 필수(빈 목록이면 방 전체 완료되는 사고 방지), 중복 제거
const ackCalls = [];
B.markPingsDone_ = (room, target, ids) => { ackCalls.push([room, target, ids]); return ids.length; };
B.cacheDrop_ = () => {};
eq('ack requires room', B.handleAck_({ target: '뮤즈', ack_ids: ['p1'] }).error, 'room_id_required');
eq('ack requires target', B.handleAck_({ room_id: 'general', ack_ids: ['p1'] }).error, 'target_required');
eq('ack empty ids rejected', B.handleAck_({ room_id: 'general', target: '뮤즈', ack_ids: [] }).error, 'ack_ids_required');
eq('ack non-array ids rejected', B.handleAck_({ room_id: 'general', target: '뮤즈', ack_ids: 'p1' }).error, 'ack_ids_must_be_array');
const ackRes = B.handleAck_({ room_id: 'general', target: '뮤즈', ack_ids: ['p1', 'p1', ' p2 '] });
eq('ack ok dedupes ids', [ackRes.ok, ackRes.acked], [true, 2]);
eq('ack calls markPingsDone', ackCalls, [['general', '뮤즈', ['p1', 'p2']]]);

/* ---------- 프론트 ---------- */
const htmlCandidates = [
  path.join(__dirname, '..', 'work', 'messenger', 'index.html'),
  path.join(__dirname, '..', 'web', 'messenger', 'index.html'),
];
const html = fs.readFileSync(htmlCandidates.find(f => fs.existsSync(f)), 'utf8');
ok('front delete menu only for mine', html.includes("m.author === ME ? '<button") && html.includes('confirmDeleteMsg'));
ok('front delete calls delete_message', html.includes('action: "delete_message"'));
ok('front delete handles undeployed backend', html.includes('unknown_action') && html.includes('백엔드 배포 대기'));
ok('front overdue badge shows silence label', html.includes('10분+ 무응답'));
ok('front has no remention code', !html.includes('remention') && !html.includes('자동 재호출'));
// 빨간 바탕(overdue) 방에서 상태·무응답 배지가 flex-shrink:0이라
// 방 이름(<b>, overflow:hidden)이 0너비로 눌려 안 보이던 버그 회귀 방지:
// 이름에 최소 너비를 보장해 배지가 다음 줄로 wrap되게 하고 색상도 명시한다.
const roomNameCss = (html.match(/\.roomItem b\{([^}]*)\}/) || [])[1] || '';
ok('room name keeps min-width against badges', /min-width:\s*(1[0-9]{2}|[2-9][0-9]{2})px/.test(roomNameCss));
ok('room name color explicit', /color:\s*#f2f2f4/.test(roomNameCss) && html.includes('.roomItem.overdue b{color:#fff}'));
ok('room top row wraps badges', /\.roomItem \.rtop\{[^}]*flex-wrap:wrap/.test(html));
ok('sw cache bumped for room-name fix', fs.readFileSync(path.join(__dirname, '..', 'web', 'messenger', 'sw.js'), 'utf8').includes('ai-messenger-v36'));

const start = html.indexOf('const OVERDUE_MS');
const end = html.indexOf('function renderOverdueState()');
const state = { cache: {} };
const roomStatusOf = r => ({ kind: r._kind || 'working', label: r._label || '뮤즈 작업 중' });
eval(html.slice(start, end) + ';global.__ov = roomOverdueInfo;');
const frontOverdue = global.__ov;
const now = Date.now();
// 서버 필드 있음: 11분 무응답 → 빨간 바탕
eq('front server overdue', frontOverdue({ id: 'r', overdue_since: now - 11 * MIN, overdue_ais: ['뮤즈'] }),
  { overdue: true, ais: ['뮤즈'], since: now - 11 * MIN });
// 서버가 0(무응답 아님) → 폴백으로 뒤집지 않음
eq('front server zero authoritative', frontOverdue({ id: 'r', overdue_since: 0, overdue_ais: [], last_message_ts: now - 30 * MIN, last_message_author: '뮤즈' }).overdue, false);
// 서버 필드 없음(구버전) + 작업 중 상태로 11분 침묵 → 폴백 빨간 바탕
const fb = frontOverdue({ id: 'r', last_message_ts: now - 11 * MIN, last_message_author: '뮤즈' });
eq('front fallback overdue', [fb.overdue, fb.ais], [true, ['뮤즈']]);
// 완료 상태면 폴백도 켜지지 않음
eq('front fallback done not overdue', frontOverdue({ id: 'r', _kind: 'done', last_message_ts: now - 30 * MIN, last_message_author: '뮤즈' }).overdue, false);

console.log(fail ? fail + ' FAIL' : 'ALL PASS');
process.exit(fail ? 1 : 0);
