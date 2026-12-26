"""Render a short silent T-cam clip directly from the self-contained player."""
import shutil
import subprocess
import time

from playwright.sync_api import sync_playwright
from browser import ROOT, frame

if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=shutil.which("chromium"),
          args=["--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
        page = b.new_page(offline=True, viewport={"width":960,"height":540})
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
            click("#explore");click("#closeDrawer");click("#settings");click('[data-option="low"]')
            window.scrub=at=>{
              const el=document.querySelector('#seek')
              el.value=at
              el.dispatchEvent(new Event('input'))
              return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))
            }
            click('[data-n="6"]')
            click("#camera");click('[data-option="tcam"]')
            return window.scrub(4620.8)
        }""")
        page.wait_for_function("document.documentElement.dataset.carReady==='6'")
        frame(page)
        page.add_style_tag(content="*,*::before,*::after{transition:none!important;animation:none!important}")
        dest=ROOT/'media/Baku-40-Hadjar.mp4'
        start=time.monotonic()
        proc=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','image2pipe','-framerate','18',
          '-c:v','mjpeg','-i','-','-an','-c:v','libx264','-threads','2','-crf','16',
          '-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],stdin=subprocess.PIPE)
        print("Ready",flush=True)
        try:
            for i in range(90):
                page.evaluate('x=>window.scrub(x)',4620.8+i/18)
                pic=page.screenshot(type="jpeg",quality=95)
                if i in (0,24,52,89):
                    (ROOT/'captures'/('drive-%02d.jpg'%i)).write_bytes(pic)
                proc.stdin.write(pic)
                if i%10==0:
                    print('Frame',i,round(time.monotonic()-start,2),flush=True)
        finally:
            proc.stdin.close()
            b.close()
        assert proc.wait()==0 and not fail,fail
        print(dest)
