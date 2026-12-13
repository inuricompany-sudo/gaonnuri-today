"""AI 메신저 라이브 검증 — 방 전환 버그 + PWA (390×844 모바일)

    python3 tools/verify_messenger.py
"""
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

URL = "https://inuricompany-sudo.github.io/gaonnuri-today/messenger/"
API = "https://script.google.com/macros/s/AKfycbwNQ5wYepcTj3Weq3eYRnxugqvQwvWeblSrGylmZxJeSL88bASS1eo8Hw1bQXuUCwxU/exec"
OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../../downloads"))
os.makedirs(OUT, exist_ok=True)

UA_ANDROID = ("Mozilla/5.0 (Linux; Android 13; SM-S911N) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36")

MONITOR = """
() => {
  window.__emptyHits = [];
  const check = () => {
    document.querySelectorAll('#chat .empty').forEach(el => {
      const t = (el.innerText || '').trim();
      if (t.indexOf('아직 대화가 없습니다') >= 0 && !el.dataset.counted) {
        el.dataset.counted = '1';
        window.__emptyHits.push({ room: (window.__state_room || '?'), text: t.slice(0, 30), t: performance.now() });
      }
    });
  };
  const mo = new MutationObserver(check);
  mo.observe(document.getElementById('chat'), { childList: true, subtree: true, characterData: true });
  check();
}
"""


def rooms_messages():
    import urllib.request
    out = {}
    for rid in ("general", "ai-messenger", "room-mxljpqub"):
        with urllib.request.urlopen(f"{API}?action=messages&room={rid}&since=0", timeout=30) as r:
            d = json.loads(r.read().decode())
        out[rid] = len(d.get("messages") or [])
    return out


def main():
    counts = rooms_messages()
    print("방별 메시지 수:", counts)
    result = {"counts": counts, "switches": [], "errors": [], "console": []}

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROME", "/workspace/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome"))
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3,
                                  is_mobile=True, has_touch=True, user_agent=UA_ANDROID)
        page = ctx.new_page()
        page.on("pageerror", lambda e: result["errors"].append(str(e)))
        page.on("console", lambda m: result["console"].append(m.type + ": " + m.text) if m.type in ("error", "warning") else None)

        page.goto(URL, wait_until="domcontentloaded")
        page.wait_for_selector("#chat .msg", timeout=45000)
        page.evaluate(MONITOR)

        order = [("전체 소통방", "general"), ("AI 메신저 개발", "ai-messenger"), ("뮤즈", "room-mxljpqub")]
        # 방 이름 → id 매핑을 페이지에서 읽는다
        page.wait_for_function("document.querySelectorAll('#rooms button').length >= 4")

        def click_room(name):
            page.click(f"#rooms button:has-text('{name}')")

        seq = ["AI 메신저 개발", "뮤즈", "전체 소통방", "뮤즈", "AI 메신저 개발", "전체 소통방"]
        for name in seq:
            t0 = time.time()
            page.evaluate("window.__emptyHits = []")
            click_room(name)
            # 전환 직후 화면 상태를 100ms 간격으로 관찰
            samples = page.evaluate("""async () => {
              const out = [];
              const chat = document.getElementById('chat');
              for (let i = 0; i < 12; i++) {
                out.push({
                  ms: Math.round(performance.now()),
                  msgs: chat.querySelectorAll('.msg').length,
                  text: (chat.innerText || '').slice(0, 40).replace(/\\n/g, ' | ')
                });
                await new Promise(r => setTimeout(r, 100));
              }
              return out;
            }""")
            hits = page.evaluate("window.__emptyHits")
            first = next((s for s in samples if s["msgs"] > 0), None)
            result["switches"].append({
                "room": name,
                "emptyHits": len(hits),
                "firstMsgSample": first,
                "samples": samples[:4],
            })
            print(f"[{name}] 빈화면오표시={len(hits)} 첫 대화 표시={first['ms'] if first else None}ms")

        page.wait_for_timeout(1200)
        page.screenshot(path=os.path.join(OUT, "messenger_room_switch_mobile.png"))

        # PWA 검사
        pwa = page.evaluate("""async () => {
          const r = await fetch('./manifest.webmanifest');
          const m = await r.json();
          const regs = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistrations() : [];
          return {
            manifest: m,
            sw: regs.length,
            controlling: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
            standaloneNow: window.matchMedia('(display-mode: standalone)').matches,
            installBtnHidden: document.getElementById('installBtn').hidden,
            metas: {
              viewport: document.querySelector('meta[name=viewport]').content,
              appleCapable: document.querySelector('meta[name=apple-mobile-web-app-capable]').content,
              appleStatus: document.querySelector('meta[name=apple-mobile-web-app-status-bar-style]').content,
              mobileCapable: document.querySelector('meta[name=mobile-web-app-capable]').content,
              theme: document.querySelector('meta[name=theme-color]').content
            },
            installAvailable: window.installAvailable === undefined ? null : window.installAvailable
          };
        }""")
        pwa["icons"] = {}
        for i in pwa["manifest"]["icons"]:
            src = i["src"].replace("./", "")
            pwa["icons"][src] = page.evaluate("""async (u) => {
              const r = await fetch(u); return r.status + ' ' + (await r.blob()).size;
            }""", src)
        result["pwa"] = pwa
        print("manifest display:", pwa["manifest"]["display"], "| SW:", pwa["sw"], "| controlling:", pwa["controlling"])

        # 설치 안내 시트 (버튼 탭)
        page.click("#installBtn")
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(OUT, "messenger_pwa_mobile.png"))
        page.screenshot(path=os.path.join(OUT, "messenger_pwa_tip_mobile.png"))
        tip = page.inner_text("#installTipBody")
        result["installTip"] = tip[:300]
        page.evaluate("closeInstallTip()")

        # 다시 열었을 때(서비스 워커가 제어) 방 전환 재검증
        page.reload(wait_until="domcontentloaded")
        page.wait_for_selector("#chat .msg", timeout=45000)
        page.evaluate(MONITOR)
        page.click("#rooms button:has-text('뮤즈')")
        page.wait_for_timeout(600)
        page.click("#rooms button:has-text('전체 소통방')")
        hits2 = page.evaluate("window.__emptyHits")
        result["reload_emptyHits"] = len(hits2)
        result["reload_msgs"] = page.evaluate("document.querySelectorAll('#chat .msg').length")
        print("재방문(reload) 후 빈화면오표시:", len(hits2), "메시지:", result["reload_msgs"])

        browser.close()

    print(json.dumps({k: v for k, v in result.items() if k != "switches"}, ensure_ascii=False, indent=1)[:2500])
    with open("/tmp/messenger_verify.json", "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    bad = [s for s in result["switches"] if s["emptyHits"]]
    print("결과:", "OK" if not bad and not result["errors"] else "문제 있음", bad)


if __name__ == "__main__":
    main()
