"""Capture clean Turn 1 camera stills from the self-contained build."""
import shutil
import subprocess
import time

from playwright.sync_api import sync_playwright
from browser import ROOT, frame

if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=shutil.which("chromium"),
          args=["--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
        page = b.new_page(offline=True, viewport={"width":1280,"height":720})
        fail = []
        page.on("pageerror", lambda e:fail.append(str(e)))
        page.set_default_timeout(180000)
        html = (ROOT / 'media/Baku-26.html').read_text()
        head, rest = html.split("<script>window.BAKU=",1)
        encoded, tail = rest.split("</script>",1)
        page.evaluate("window.parts=[]")
        for start in range(0,len(encoded),1_000_000):
            page.evaluate("s=>window.parts.push(s)",encoded[start:start+1_000_000])
        page.evaluate("()=>{window.BAKU=JSON.parse(window.parts.join(''));delete window.parts}")
        page.set_content(head+tail)
        page.wait_for_selector("#app.ready",state="attached")
        page.evaluate("""()=>{
            const click = q=>document.querySelector(q).click()
            click("#explore");click("#closeDrawer");
            window.scrub=at=>{
              const el=document.querySelector('#seek')
              el.value=at
              el.dispatchEvent(new Event('input'))
              return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))
            }
            click('[data-n="81"]')
            click("#camera");click('[data-option="tv"]')
            return window.scrub(4622.16)
        }""")
        page.wait_for_function("document.documentElement.dataset.carReady==='81'")
        frame(page)

        page.keyboard.press('h')
        frame(page)
        page.mouse.move(15,12)
        def save(tag):
            frame(page)
            page.screenshot(path=str(ROOT/'captures'/('hud-lock-'+tag+'.jpg')),type='jpeg',quality=96)
            print('Captured',tag,fail,flush=True)
        save('broadcast')
        page.keyboard.press('9')
        page.mouse.move(610,430)
        page.mouse.down()
        page.mouse.move(610,581)
        page.mouse.up()
        page.mouse.wheel(0,530)
        save('overhead')
        b.close()
