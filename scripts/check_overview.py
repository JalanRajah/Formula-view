"""Regression tests on the self-contained export, in an isolated offline document."""
from browser import ROOT, RACE, frame, seek, capture
from playwright.sync_api import sync_playwright
import shutil


def verify(lines=False):
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=shutil.which("chromium"),args=["--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
        p = b.new_page(offline=True,viewport={"width":1366,"height":768} if lines else {"width":1917,"height":912})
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
        p.evaluate("""()=>{
          const click=q=>document.querySelector(q).click()
          click("#explore");click("#closeDrawer");click("#settings");click('[data-option="low"]')
          const el=document.querySelector('#seek')
          el.value=2820
          el.dispatchEvent(new Event('input'))
          click('[data-n="3"]')
          click("#camera");click('[data-option="map"]')
        }""")
        frame(p)
        p.wait_for_function("document.documentElement.dataset.carReady==='3'")
        def debug():
            print("mode",txt("#cameraName"),"tags",p.locator("#names .tag:visible").all_text_contents(),"marks",p.locator(".map-mark:visible").count(),flush=True)
        debug()
        assert txt('#cameraName')=='赛道全景'
        def check(n):
            assert p.locator('.map-mark:visible').count()==n
            assert p.locator('.map-mark.selected:visible').count()==1
            assert p.locator('.map-mark.selected:visible').get_attribute("data-driver")==txt("#number")
            print('names',p.locator('.map-name:visible').all_text_contents(),flush=True)
            assert p.evaluate("""()=>[...document.querySelectorAll('.map-mark:not([hidden])')].every(b=>{
                const a=b.getBoundingClientRect(), x=a.x+10,y=a.y+10
                return x>0&&y>0&&x<=innerWidth&&y<document.querySelector('#transport').getBoundingClientRect().top
            })""")
        snap('overview')
        check(20)
        assert txt('.map-mark.selected b')=='3'
        assert p.locator('[data-driver="6"].map-mark .map-name').is_visible()
        assert p.locator('[data-driver="14"].map-mark').is_hidden()
        if lines:
            # Cover the actual driver assets, camera swap, direction change and run to the line.
            key('o')
            key('3')
            for name, at, mode in [
                ('ver-start',2820,'3'),
                ('ver-t1',2822.88,'3'),
                ('ver-t4',2849.8,'1'),
                ('ver-castle',2874.55,'3'),
                ('ver-t15',5850.65,'2'),
                ('ver-straight',5881.55,'3'),
            ]:
                key(mode)
                seek(p,at)
                snap(name)
                assert txt('#number')=='3' and float(p.locator('#seek').input_value())==at
            for number, at, mode, tag in [
                (6,4622.16,'3','had-pia-lock'),
                (81,4622.16,'8','pia-lock'),
                (43,4059.8,'3','col-restart')
            ]:
                seek(p,at)
                p.evaluate("n=>document.querySelector('[data-n=\"'+n+'\"]').click()",number)
                p.wait_for_function("n=>document.documentElement.dataset.carReady===String(n)",arg=number)
                key(mode)
                snap(tag)
                assert txt('#number')==str(number)
            seek(p,2820)
            key('0')
            check(20)
            assert not errors, errors
            b.close()
            print('Driver views passed',flush=True)
            return
        tap('[data-driver="6"].map-mark .map-name')
        assert txt('#number')=='6' and txt('#time')=='47:00'
        tap('#pip')
        snap('overview-pip')
        assert txt('#cameraName')=='车载' and p.locator('.map-inset .map-mark:visible').count()==20
        tap('#pip')
        key('n')
        assert p.locator('.map-name:visible').count()==1
        key('n')
        check(20)
        assert p.locator('.map-name:visible').count()==0
        key('n')
        resize(1534,730)
        seek(p,4188)
        check(17)
        print("pit",p.locator(".map-mark.pit:visible").count(),flush=True)
        assert p.locator(".map-mark.pit:visible").count()==4
        snap('overview-pit')
        seek(p,2820)
        check(20)
        snap('overview-125')
        resize(390,844)
        check(20)
        snap('overview-mobile')
        seek(p,11.46)
        check(22)
        key('7')
        assert p.locator('#overview').is_hidden()
        key('n')
        key('n')
        key('0')
        check(22)
        assert p.locator('.map-name:visible').count()>0
        key('7')
        assert p.locator('.tag:visible').count()==0
        assert not errors,errors
        print('Overview passed',flush=True)
        b.close()
if __name__=='__main__':
    import sys
    verify('--lines' in sys.argv)
