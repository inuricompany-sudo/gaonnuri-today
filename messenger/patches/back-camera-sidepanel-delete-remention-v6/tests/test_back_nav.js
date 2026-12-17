// index.html의 뒤로가기 상태기계를 스텁 DOM/history로 검증
const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','web','messenger','index.html'),'utf8');
const start=html.indexOf('let navView'); const end=html.indexOf('function currentRoom()');
if(start<0||end<0) throw new Error('nav code not found');
const code=html.slice(start,end);
// stubs
const els={}; const mk=()=>({hidden:true,classList:{_s:new Set(),contains(c){return this._s.has(c)},remove(c){this._s.delete(c)},add(c){this._s.add(c)}}});
const $=id=>els[id]||(els[id]=mk());
els.roomsPanel=mk(); els.roomsPanel.hidden=true;
let page='chat'; const showRoomsPage=p=>{page=p}; const renderRooms=()=>{};
let switched=null; const switchRoom=id=>{switched=id};
const closeLight=()=>{els.light.hidden=true}, closeDrawer=()=>{els.drawerBack.hidden=true},
      closeMsgMenu=()=>{}, closeAttachMenu=()=>{els.attachMenu.hidden=true};
// history stack
const stack=[{gaonnuriView:null}]; let idx=0; let popHandler=null;
const history={get state(){return stack[idx]},
  pushState(s){stack.length=idx+1;stack.push(s);idx++},
  replaceState(s){stack[idx]=s},
  back(){ if(idx>0){idx--; popHandler({state:stack[idx]});} }};
const window={addEventListener:(ev,fn)=>{if(ev==='popstate')popHandler=fn}};
eval(code+';global.__nav={get view(){return navView},pickRoom,openRoomsPanel,closeRoomsPanel,navPush};');
const nav=global.__nav; const pick=nav.pickRoom, openRooms=nav.openRoomsPanel, closeRooms=nav.closeRoomsPanel, push=nav.navPush;
let fail=0; const eq=(name,got,exp)=>{const ok=got===exp; if(!ok)fail++; console.log(ok?'PASS':'FAIL',name,got,'expected',exp)};
// 시작: [rooms, chat], 채팅 화면
eq('init view',nav.view,'chat'); eq('init stack',stack.map(s=>s.gaonnuriView).join(','),'rooms,chat');
// 채팅에서 뒤로가기 -> 방선택
history.back(); eq('chat back -> rooms',nav.view,'rooms'); eq('panel shown',els.roomsPanel.hidden,false); eq('tab chat',page,'chat');
// 방 선택 -> 채팅, 다시 뒤로 -> 방선택
pick('general'); eq('pick -> chat',nav.view,'chat'); eq('switched',switched,'general');
history.back(); eq('chat back again -> rooms',nav.view,'rooms');
// 앱스토어 탭 -> 뒤로 -> 방선택(채팅 탭)
push('apps'); eq('apps view',nav.view,'apps'); eq('tab apps',page,'apps');
history.back(); eq('apps back -> rooms',nav.view,'rooms'); eq('tab back to chat',page,'chat');
// UI 뒤로가기 버튼 경로
pick('general'); openRooms(); eq('UI back -> rooms',nav.view,'rooms');
// ✕ 닫기 -> 채팅, 뒤로 -> 방선택
closeRooms(); eq('close X -> chat',nav.view,'chat');
history.back(); eq('after X, back -> rooms',nav.view,'rooms');
// 네이티브 브리지: 방선택에서는 false(종료 허용), 채팅에서는 true+방선택
eq('native back at rooms',window.__gaonnuriHandleBack(),false);
pick('general'); eq('native back at chat',window.__gaonnuriHandleBack(),true); eq('native -> rooms',nav.view,'rooms');
// 오버레이 열림: 뒤로가기는 오버레이만 닫고 화면 유지
pick('general'); els.light.hidden=false; history.back();
eq('overlay closed',els.light.hidden,true); eq('still chat',nav.view,'chat');
history.back(); eq('next back -> rooms',nav.view,'rooms');
console.log(fail?fail+' FAIL':'ALL PASS'); process.exit(fail?1:0);
