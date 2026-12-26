"""Regression test the actual built race in Chromium without a server or credentials."""
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from time import monotonic
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
out = root / 'captures'
out.mkdir(exist_ok=True)
start = monotonic()
errors = []


def log(*args):
    print(round(monotonic() - start, 2), *args, flush=True)


def serve(route):
    url = urlparse(route.request.url)
    path = (dist / (url.path.lstrip('/') or 'index.html')).resolve()
    if url.netloc == 'baku.test' and path.is_relative_to(dist) and path.is_file():
        return route.fulfill(path=path)
    errors.append(url.path)
    route.abort()


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=shutil.which('chromium'),
        args=['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'])
    p = b.new_page(offline=True, viewport={'width': 1400, 'height': 800})
    p.set_default_timeout(300000)
    p.on('pageerror', lambda e: (log(str(e)), errors.append(str(e))))
    p.on('console', lambda m: log(m.text[:200]) if m.type == 'error' else None)
    p.route('**/*', serve)
    p.add_init_script('''localStorage.setItem("baku26.audio.v1", JSON.stringify({muted:true}))''')
    p.clock.install()

    def capture(name,expect):
        # Freeze the browser's simulation time, not the replay's pause control.
        # Offline caption fallback, real scene and normal production playback.
        assert p.locator('#trHud').is_hidden() and not p.locator('#trNext').count()
        p.clock.pause_at(datetime.fromtimestamp((p.evaluate('Date.now()')+2500)/1000, timezone.utc))
        p.evaluate("document.querySelector('#play').click()")
        p.clock.run_for(20)
        text=p.locator('#trHud').inner_text()
        log(name,text)
        assert expect in text and p.locator('#trHud').is_visible(),text
        p.screenshot(path=out/('V12-'+name+'.jpg'),type='jpeg',quality=96,animations='disabled',timeout=130000)
        p.evaluate("document.querySelector('#play').click()")
        assert p.locator('#trHud').is_hidden()
        p.clock.resume()

    p.goto('http://baku.test/?driver=63&t=2964&camera=tv&pip=0&quality=low')
    p.wait_for_function("document.querySelector('#app.ready') || document.querySelector('#load')?.innerText.includes('无法载入')")
    assert not p.locator('#load').count(), p.locator('#load').inner_text()
    p.wait_for_function("document.documentElement.dataset.carReady==='63'")
    log('loaded', p.locator('#number').text_content())
    p.wait_for_function("document.querySelectorAll('#transport [data-glass-ready]').length===4")
    assert p.locator('#tower .row .tw-team svg').count() == 22
    assert p.locator('#trMarks i').count() == 14
    assert p.locator('#radio').get_attribute('data-channel') == 'tv'
    assert p.locator('#drawer').is_hidden()
    capture('TV','软胎')
    if '--screenshots' in sys.argv:
        # Short path for the two reference frames in the README.
        p.evaluate('''() => {
            const seek=document.querySelector('#seek')
            seek.value='2644.93'
            seek.dispatchEvent(new Event('input'))
        }''')
        p.keyboard.press('1')
        p.wait_for_function("document.querySelector('#cameraName').innerText==='驾驶舱' && document.querySelector('#seek').valueAsNumber<2645")
        assert p.locator('#trHud').is_hidden() and not p.locator('#trNext').count()
        p.screenshot(path=out/'V12-idle.jpg',type='jpeg',quality=95)
        p.evaluate('''() => {
            const seek=document.querySelector('#seek')
            seek.value='2647.9'
            seek.dispatchEvent(new Event('input'))
        }''')
        p.wait_for_function("document.querySelector('#seek').valueAsNumber>2647")
        capture('cockpit','检查轮胎')
        assert not errors, errors
        log('PASS latest build, silent lead-in and both camera captions')
        b.close()
        sys.exit(0)
    p.keyboard.press('3')
    p.wait_for_function("document.querySelector('#trHud').hidden && document.querySelector('#radio').dataset.channel==='63'")
    assert p.locator('#trMarks i').count() == 2
    p.evaluate("""()=>{
       document.querySelector('#ranking .row[data-n="3"]').click()
       const seek = document.querySelector('#seek')
       seek.value='2930.10'
       seek.dispatchEvent(new Event('input'))
    }""")
    p.wait_for_function("document.documentElement.dataset.carReady==='3' && document.querySelector('#seek').valueAsNumber>2929")
    assert p.locator('#trMarks i').count() == 3
    assert p.locator('#radio').get_attribute('data-channel') == '3'
    assert p.locator('#cameraName').inner_text() == '车载'
    capture('driver','软胎')
    p.keyboard.press('r')
    p.wait_for_selector('#trArchive')
    log('archive',p.locator('.tr-source').inner_text())
    assert p.locator('.tr-item').count()==31
    assert 'VER' in p.locator('.tr-source').inner_text()
    p.locator('[data-transcript]').click()
    assert p.locator('#trLines button').count() == 3
    assert '耐心' in p.locator('#trLines').inner_text()
    p.screenshot(path=out/'V12-panel.jpg', type='jpeg', quality=94)
    # Group non-rendering interactions. Software WebGL is costly in CI.
    p.evaluate("""()=>{
      const q=s=>document.querySelector(s)
      const press=s=>q(s).click()
      const check=(ok,msg)=>{if(!ok)throw Error(msg)}
      q('#trPilot').value='3'; q('#trPilot').dispatchEvent(new Event('change',{bubbles:true}))
      check(document.querySelectorAll('.tr-item').length===4,'filter')
      press('[data-lang=en]')
      check(q('.tr-player .tr-caption').innerText.toLowerCase().includes('softs'),'english')
      press('[data-lang=zh]')
      press('[data-mode=off]')
      check(!q('#trMarks i'),'off')
      press('[data-mode=auto]')
      check(document.querySelectorAll('#trMarks i').length===3,'auto')
      press('[data-tab=positions]')
      check(!q('#trArchive'),'positions')
      press('[data-tab=events]')
      press('[data-filter=radio]')
      check(q('#trArchive'),'radio')
      press('#closeDrawer')
    }""")
    p.keyboard.press('ArrowRight')
    p.wait_for_function("document.querySelector('#seek').valueAsNumber>2933")
    capture('engineer','风险')
    p.keyboard.press('7')
    p.wait_for_function("document.querySelector('#trHud').hidden && document.querySelector('#radio').dataset.channel==='tv'")
    p.evaluate("""()=>{
      document.querySelector('#ranking .row[data-n="63"]').click()
      const s=document.querySelector('#seek')
      s.value='2647.9';s.dispatchEvent(new Event('input'))
    }""")
    p.keyboard.press('1')
    p.wait_for_function("document.documentElement.dataset.carReady==='63' && document.querySelector('#cameraName').innerText==='驾驶舱'")
    capture('cockpit','检查轮胎')
    p.locator('#settings').click()
    assert p.locator('#teamLevel').count() == 1
    log('TV / T-cam / #63 to #3 / seek / R / languages / transcript / settings passed')
    assert not errors, errors
    b.close()
