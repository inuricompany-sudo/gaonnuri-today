// ④ 메시지 삭제 + ⑤ 10분 무응답 자동 재멘션 검증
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

// 자동 재멘션 발행: 메시지+ping 생성, 간격 안에서는 재발행 없음, 최대 횟수 제한
const appended = [], pinged = [];
B.readObjectsTail_ = () => [];
B.allPendingPings_ = () => [{ id: 'p1', room_id: 'ai-messenger', target_ai: '뮤즈', created_at: NOW - 25 * MIN, summary: '원래 지시' }];
B.appendMany_ = (name, objs) => appended.push([name, objs]);
B.addPings_ = (msg, targets) => { pinged.push([msg, targets]); return targets; };
B.cacheDrop_ = () => {};
let res = B.checkOverdueAndRemention_(NOW);
eq('remention fired once', res.rementioned, [{ room_id: 'ai-messenger', ai: '뮤즈', count: 1, silence_min: 25 }]);
ok('remention message mentions @뮤즈', appended.length === 1 && appended[0][1][0].text.includes('@뮤즈'));
eq('remention ping target', pinged[0][1], ['뮤즈']);
res = B.checkOverdueAndRemention_(NOW + 5 * MIN);
eq('no remention within interval', res.rementioned, []);
res = B.checkOverdueAndRemention_(NOW + 11 * MIN);
eq('remention again after interval', res.rementioned.length, 1);
eq('remention count increments', res.rementioned[0].count, 2);
B.saveRementionState_('ai-messenger', '뮤즈', 'p1', { count: 12, last: NOW });
res = B.checkOverdueAndRemention_(NOW + 60 * MIN);
eq('remention capped at max', res.rementioned, []);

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

/* ---------- 프론트 ---------- */
const htmlCandidates = [
  path.join(__dirname, '..', 'work', 'messenger', 'index.html'),
  path.join(__dirname, '..', 'web', 'messenger', 'index.html'),
];
const html = fs.readFileSync(htmlCandidates.find(f => fs.existsSync(f)), 'utf8');
ok('front delete menu only for mine', html.includes("m.author === ME ? '<button") && html.includes('confirmDeleteMsg'));
ok('front delete calls delete_message', html.includes('action: "delete_message"'));
ok('front delete handles undeployed backend', html.includes('unknown_action') && html.includes('백엔드 배포 대기'));
ok('front overdue badge shows remention count', html.includes('자동 재호출 '));

const start = html.indexOf('const OVERDUE_MS');
const end = html.indexOf('function renderOverdueState()');
const state = { cache: {} };
const roomStatusOf = r => ({ kind: r._kind || 'working', label: r._label || '뮤즈 작업 중' });
eval(html.slice(start, end) + ';global.__ov = roomOverdueInfo;');
const frontOverdue = global.__ov;
const now = Date.now();
// 서버 필드 있음: 11분 무응답 → 빨간 바탕
eq('front server overdue', frontOverdue({ id: 'r', overdue_since: now - 11 * MIN, overdue_ais: ['뮤즈'], remention_count: 2 }),
  { overdue: true, ais: ['뮤즈'], since: now - 11 * MIN, rementions: 2 });
// 서버가 0(무응답 아님) → 폴백으로 뒤집지 않음
eq('front server zero authoritative', frontOverdue({ id: 'r', overdue_since: 0, overdue_ais: [], last_message_ts: now - 30 * MIN, last_message_author: '뮤즈' }).overdue, false);
// 서버 필드 없음(구버전) + 작업 중 상태로 11분 침묵 → 폴백 빨간 바탕
const fb = frontOverdue({ id: 'r', last_message_ts: now - 11 * MIN, last_message_author: '뮤즈' });
eq('front fallback overdue', [fb.overdue, fb.ais], [true, ['뮤즈']]);
// 완료 상태면 폴백도 켜지지 않음
eq('front fallback done not overdue', frontOverdue({ id: 'r', _kind: 'done', last_message_ts: now - 30 * MIN, last_message_author: '뮤즈' }).overdue, false);

console.log(fail ? fail + ' FAIL' : 'ALL PASS');
process.exit(fail ? 1 : 0);
