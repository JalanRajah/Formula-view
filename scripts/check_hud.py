"""Regression tests on the self-contained export, in an isolated offline document."""
from browser import ROOT, RACE, frame, seek, capture
from playwright.sync_api import sync_playwright
import shutil


def verify():
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=shutil.which("chromium"),args=["--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
        p = b.new_page(offline=True,viewport={"width":1280,"height":720})
        errors=[]
        p.on("pageerror",lambda exc:(errors.append(str(exc)),print("error",exc,flush=True)))
        p.on("console",lambda m: errors.append(m.text) if m.type=="error" else None)
        p.on("request",lambda req: errors.append(req.url[:80]) if req.url.startswith("http") else None)
        p.set_default_timeout(90000)
        # Stream large inline data in chunks, then load the unchanged module.
        # This keeps the test independent of any HTTP listener or site session.
        html=(ROOT/"media/Baku-26.html").read_text()
        prefix,rest=html.split("<script>window.BAKU=",1)
        encoded,tail=rest.split("</script>",1)
        p.evaluate("window.parts=[]")
        for start in range(0,len(encoded),1_000_000):
            p.evaluate("s=>{window.parts.push(s)}",encoded[start:start+1_000_000])
        p.evaluate("()=>{window.BAKU=JSON.parse(window.parts.join(''));delete window.parts}")
        p.set_content(prefix+tail)
        print("Loaded file",flush=True)
        try:
            p.wait_for_selector("#app.ready",state="attached")
        except Exception:
            print(p.locator("body").inner_text()[:500],errors)
            raise
        def txt(q):return p.locator(q).inner_text()
        def tap(q):
            p.locator(q).click(timeout=90000)
            frame(p)
        def key(k):
            p.keyboard.press(k)
            frame(p)
        def resize(w,h):
            p.set_viewport_size(dict(width=w,height=h))
            frame(p)
        def snap(tag):
            p.mouse.move(547,213)
            p.wait_for_timeout(450)
            capture(p,"hud-"+tag)
            print(tag, txt("#time"), txt("#number"),txt("#lap"),txt("#cameraName"),errors,flush=True)
        print("boot",errors,p.locator("#explore").count(),flush=True)
        p.evaluate("""()=>{
          const click=q=>document.querySelector(q).click()
          click("#explore");click("#closeDrawer");click("#settings");click('[data-option="low"]')
          const el=document.querySelector('#seek')
          el.value=11.46
          el.dispatchEvent(new Event('input'))
          click('[data-n="1"]')
        }""")
        frame(p)
        print("start",errors,txt("#time"),flush=True)
        p.wait_for_function("document.documentElement.dataset.carReady==='1'")
        resize(1917,915)
        snap("grid")
        assert txt('#speed')=='197' and txt('#gear')=='5'
        assert txt('[data-n="81"] .gap')=='—' and txt('[data-n="16"] .gap')=='—'
        assert p.locator('#tower .row:visible').count()==22
        assert p.locator('#tower .tw-team svg').count()==22
        assert p.locator('.tag:visible').count()==1
        assert p.locator('#pip').is_visible()
        for q,wh in [('#pip',(290,137)),('#card',(680,69)),('#transport',(1883,59))]:
            box=p.locator(q).bounding_box()
            print(q,box)
            assert abs(box['width']-wh[0])<1.5 and abs(box['height']-wh[1])<1.5
        tap("#pip")
        assert txt("#cameraName")=="车载"
        snap("onboard")
        tap("#pip")
        assert txt("#cameraName")=="转播"
        tap('[data-n="63"]')
        key("8")
        seek(p,4188)
        p.wait_for_function("document.documentElement.dataset.carReady==='63'")
        snap("diversion")
        assert '通过维修区' in txt('#notice') and '5.3' in txt('#laneTime')
        seek(p,5701)
        snap("turn")
        assert txt('.tw-distance:visible')=='+0.62' and txt('#turnNumber')=='4'
        seek(p,5879)
        snap("finish")
        assert txt('.tw-distance:visible')=='+0.40'
        tap('#compact')
        assert p.locator('#tower .row:visible').count()==10
        tap('#compact')
        tap('#delta')
        assert txt('#delta') == 'Interval'
        key('o')
        assert not p.locator('#pip').is_visible()
        key('o')
        key('g')
        assert p.locator('#track').is_visible()
        key('Escape')
        key('h')
        assert not p.locator('#hud').is_visible()
        key('h')
        key('d')
        assert p.locator('#drawer').is_visible()
        snap('data')
        key('Escape')
        key('j')
        assert p.locator('#drawer [data-event]').count()>=28
        key('Escape')
        resize(1366,768)
        key('7')
        seek(p,13.43)
        assert txt('[data-n="81"] .pos')=='2'
        snap('medium')
        tap('#settings')
        snap('settings')
        key('Escape')
        box=p.locator('#seek').bounding_box()
        p.mouse.click(box['x']+box['width']*.31,box['y']+box['height']/2)
        frame(p)
        assert .30<float(p.locator('#seek').input_value())/RACE['duration']<.32
        resize(390,844)
        seek(p,11.46)
        snap('mobile')
        assert not p.locator('#pip').is_visible()
        for d in RACE['drivers']:
            n=str(d["n"])
            p.locator('[data-n="'+n+'"]').evaluate('el=>el.click()')
            frame(p)
            assert txt('#number')==n
            assert p.locator('#identity svg').get_attribute('data-team-mark') == p.locator('[data-n="'+n+'"] .tw-team svg').get_attribute('data-team-mark')
        print("22 selections",flush=True)
        tap('#camera')
        tap('[data-option="tcam"]')
        assert txt('#cameraName')=='车载'
        tap('#rate')
        tap('[data-option="2"]')
        assert '2×' in txt('#rate')
        tap('#mute')
        tap('#play')
        p.wait_for_timeout(600)
        tap('#play')
        assert float(p.locator('#seek').input_value())>11.46
        seek(p,RACE['duration'])
        snap('classified')
        assert '1:38:02.143' in txt('#drawer')
        assert not errors,errors
        print('Offline HUD passed',flush=True)
        b.close()
if __name__=='__main__':
    verify()
