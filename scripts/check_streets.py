"""Inspect the self-contained Baku release at fixed lap-13 positions in Chromium."""
import argparse
from urllib.parse import urlparse
import shutil
from time import monotonic
from playwright.sync_api import sync_playwright
from browser import ROOT, frame

CASES = [
    ("t4-roofs",38.25,8),("gate",1364.65,3),("panorama",1381.67,0),
    ("azadliq",1326.33,6),("old-town",1375.45,6),("turn15",1381.67,6),
    ("boulevard",1407.09,6),("finish",1414.99,6),("castle",1365.75,3),
    ("brakes",1310.7,3),("approach",1355.53,6),("turn2",1317.28,6),
    ("aerial",1413.20,8),("city",1326.33,0),("castle-chase",1363.91,6),
    ("waterfront",1411,6),("pit",1309.43,6),("turn4",1337.92,6),("equipment",1330.024,6),("service",1330.2,6),("tv",1312.5,7)
]

CAMERAS = [("launch",1,7),("first",9.5,7),("track",1330.4,7),("flight",1336,7),("sweep",1348.1,7),("castle-tv",1366.5,7),("coast",1401.3,7),("finish-tv",1416.7,7),("pit-tv",4189.8,7),("verdict",5882.14,7)]
def review():
    parser = argparse.ArgumentParser()
    parser.add_argument("folder")
    parser.add_argument("cases", nargs="*")
    parser.add_argument("--width", type=int, default=1440)
    parser.add_argument("--height", type=int, default=720)
    parser.add_argument("--dist",action="store_true")
    parser.add_argument("--low", action="store_true")
    parser.add_argument("--hud", action="store_true")
    parser.add_argument("--verify-hud", action="store_true")
    args = parser.parse_args()
    out = ROOT/"captures"/args.folder
    out.mkdir(exist_ok=True, parents=True)
    targets=[next(item for item in CASES+CAMERAS if item[0]==key) for key in args.cases] if args.cases else CASES
    start = monotonic()
    log=lambda *a: print(round(monotonic()-start,1),*a,flush=True)
    errors = []
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=shutil.which("chromium"),
            args=['--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-background-timer-throttling'])
        p=b.new_page(offline=True,viewport={'width':args.width,'height':args.height})
        p.set_default_timeout(380000)
        p.on('pageerror',lambda e:(log(e),errors.append(str(e))))
        p.on('console',lambda m: (log(m.text[:450]),errors.append(m.text[:450])) if m.type=='error' else None)
        if args.dist:
            # Literal Vite output through a local Playwright route, no outbound traffic.
            def response(route):
                path=(ROOT/"dist"/(urlparse(route.request.url).path.lstrip("/") or "index.html")).resolve()
                if path.is_relative_to((ROOT/"dist").resolve()) and path.is_file():
                    return route.fulfill(path=path)
                errors.append(str(path))
                route.abort()
            p.route("http://baku.test/**",response)
            mode=["map","cockpit","visor","tcam","nose","rear","chase","tv","heli","orbit"][targets[0][2]]
            quality="low" if args.low else "auto"
            p.goto(f"http://baku.test/?driver=3&camera={mode}&t={targets[0][1]}&quality={quality}&pip=0")
            p.wait_for_selector('#app.ready',state='attached')
        else:
            p.on('request',lambda req: errors.append(req.url[:100]) if req.url.startswith('http') else None)
            # Stream large inline data in chunks, then load the unchanged module.
            # This keeps the test independent of any HTTP listener or site session.
            html=(ROOT/"media/Baku-26.html").read_text()
            prefix,rest=html.split("<script>window.BAKU=",1)
            encoded,tail=rest.split("</script>",1)
            p.evaluate("window.parts=[]")
            for index in range(0,len(encoded),1_000_000):
                p.evaluate("s=>{window.parts.push(s)}",encoded[index:index+1_000_000])
            p.evaluate("()=>{window.BAKU=JSON.parse(window.parts.join(''));delete window.parts}")
            p.set_content(prefix+tail)
            print("Loaded file",flush=True)
            p.wait_for_selector('#app.ready', state='attached')
            p.evaluate("""low=>{
              const tap=q=>document.querySelector(q).click()
              tap("#explore");tap("#closeDrawer")
              if(low){tap("#settings");tap('[data-option="low"]')}
              tap('[data-n="3"]')
              document.dispatchEvent(new KeyboardEvent('keydown',{key:'o',bubbles:true}))
            }""",args.low)
        p.wait_for_function("document.documentElement.dataset.carReady==='3'")
        p.add_style_tag(content='*{transition:none!important;animation:none!important}#restore{display:none!important}')
        if not args.hud:p.keyboard.press('h')
        log('loaded',p.locator('#number').text_content())
        for name, t, mode in targets:
            p.evaluate("""([t,m])=>{
              document.dispatchEvent(new KeyboardEvent('keydown',{key:String(m),bubbles:true}))
              const el=document.querySelector('#seek')
              el.value=t
              el.dispatchEvent(new Event('input'))
            }""",[t,mode])
            assert not errors,errors
            frame(p)
            p.wait_for_timeout(280)
            p.screenshot(path=str(out/(name+'.jpg')),type='jpeg',quality=94)
            assert abs(float(p.locator('#seek').input_value())-t)<0.015
            log(name,t,mode, p.locator('#lap').text_content() if args.hud else 'no HUD')
        if args.verify_hud:
            if not args.hud:p.keyboard.press('h')
            frame(p)
            p.wait_for_function("document.querySelectorAll('#transport [data-glass-ready]').length===4")
            assert p.locator('#tower .row:visible').count()==22
            assert p.locator('#tower .row .tw-team svg').count()==22
            for text in ['Interval','Tyre age','To leader']:
                p.locator('#delta').evaluate("b=>b.click()")
                p.wait_for_function("t=>document.querySelector('#delta').textContent.trim()===t",arg=text)
            log('22 rows, 22 badges, 4 control groups and 3 timing modes')
            for t,cond in [(4188,'SAFETY CAR'), (5890,'CHEQUERED FLAG'),(4539.75,'RACE')]:
                p.evaluate("""t=>{
                  const seek=document.querySelector('#seek')
                  seek.value=t
                  seek.dispatchEvent(new Event('input'))
                }""",t)
                p.wait_for_function("v=>document.querySelector('#condition').textContent===v",arg=cond)
                log(t,cond)
        b.close()
        assert not errors,errors
if __name__=='__main__':review()
