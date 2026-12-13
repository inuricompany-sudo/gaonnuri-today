/**
 * 관리용: 방 하나의 데이터를 시트에서 완전히 지운다 (웹앱 비노출, 편집기에서 직접 실행)
 *
 * 쓰는 법
 *   1) Apps Script 편집기에서 이 함수를 임시 파일(예: cleanup.gs)로 붙여 넣는다.
 *   2) 아래 ROOM_ID 를 지울 방 id로 바꾼다(예: 'room-test-approval').
 *   3) 함수 목록에서 deleteRoomData 를 골라 실행하면 messages·pings 의 해당 방 행과 rooms 의 방 행을 지운다.
 *   4) 끝나면 임시 파일은 지운다.
 */
function deleteRoomData() {
  var ROOM_ID = 'room-test-approval';
  var ss = SpreadsheetApp.openById('1di3L5xSwHOftnNlTaPGD5wPDXx9b-sn6vj9ClqvgR0o');
  var out = { room_id: ROOM_ID, messages: 0, pings: 0, rooms: 0 };

  var m = ss.getSheetByName('messages'), mv = m.getDataRange().getValues(), mc = mv[0].indexOf('room_id');
  for (var i = mv.length - 1; i >= 1; i--) if (String(mv[i][mc]) === ROOM_ID) { m.deleteRow(i + 1); out.messages++; }

  var p = ss.getSheetByName('pings'), pv = p.getDataRange().getValues(), pc = pv[0].indexOf('room_id');
  for (var j = pv.length - 1; j >= 1; j--) if (String(pv[j][pc]) === ROOM_ID) { p.deleteRow(j + 1); out.pings++; }

  var r = ss.getSheetByName('rooms'), rv = r.getDataRange().getValues(), rc = rv[0].indexOf('id');
  for (var k = rv.length - 1; k >= 1; k--) if (String(rv[k][rc]) === ROOM_ID) { r.deleteRow(k + 1); out.rooms++; }

  try { CacheService.getScriptCache().removeAll(); } catch (e) {}
  Logger.log(JSON.stringify(out));
  return out;
}
