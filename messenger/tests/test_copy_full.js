const fs=require('fs'), assert=require('assert');
const path=require('path');
const htmlPath=[path.join(__dirname,'index.html'),path.join(__dirname,'..','web','messenger','index.html')].find(f=>fs.existsSync(f));
const swPath=[path.join(__dirname,'sw.js'),path.join(__dirname,'..','web','messenger','sw.js')].find(f=>fs.existsSync(f));
const html=fs.readFileSync(htmlPath,'utf8');
const sw=fs.readFileSync(swPath,'utf8');
// fullMsgText 추출해 실행
const m=html.match(/function fullMsgText\(m\) \{[\s\S]*?\n\}/);
assert(m,'fullMsgText 없음');
const fullMsgText=eval('('+m[0]+')');
// 1) 요약이 짧게 잘린 글: 본문 전체가 복사돼야 한다 (실제 버그 케이스)
const long='첫 줄\n'+'본문 내용 '.repeat(100)+'마지막 줄';
assert.strictEqual(fullMsgText({text:long,summary:'첫 줄 요약',detail:''}),long);
// 2) detail == text: 중복 없이 한 번만
assert.strictEqual(fullMsgText({text:long,summary:'요약',detail:long}),long);
// 3) 본문은 머리글, detail이 긴 본문: 둘 다 포함
const r=fullMsgText({text:'머리글',summary:'머리글',detail:'긴 상세 본문'});
assert(r.includes('머리글')&&r.includes('긴 상세 본문'),r);
// 4) text 없이 summary만 / detail만
assert.strictEqual(fullMsgText({text:'',summary:'요약만',detail:''}),'요약만');
assert.strictEqual(fullMsgText({text:'',summary:'',detail:'상세만'}),'상세만');
assert.strictEqual(fullMsgText({}),'');
// 5) 기존 기능 유지 마커
for(const k of ['startMsgLongPress','openMsgMenuByEl','copyMsg','전체 복사','답장','안읽은 사람','delete_message','toggleMore','더보기']) assert(html.includes(k),k+' 누락');
// 6) 드래그 선택 허용 + 캐시 버전 상향
assert(html.includes('.bubble .body{user-select:text;-webkit-user-select:text'));
assert(sw.includes('ai-messenger-v36'));
// 7) 옛 버그 코드가 남아 있지 않다
assert(!html.includes('m.detail && m.detail.trim()'));
console.log('copy fix tests ALL PASS');
