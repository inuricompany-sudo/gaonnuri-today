// 툴바 아이콘 클릭 시 사이드패널이 열리게 한다 (크롬 114+ Side Panel API)
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((e) => console.error("sidePanel behavior", e));
});
// 이미 설치된 상태에서도 동작하도록 서비스워커 시작 시에도 설정
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((e) => console.error("sidePanel behavior", e));
