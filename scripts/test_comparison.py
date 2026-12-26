"""Check the split view in the static build using network-free Chromium routes."""
from pathlib import Path
from urllib.parse import urlparse,parse_qs
import shutil
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
out=root/'captures/verification'
out.mkdir(parents=True,exist_ok=True)
dist=root/'dist'
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=shutil.which('chromium'))
    p=b.new_page(offline=True,viewport={'width':1360,'height':820})
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    def serve(route):
        path=(dist/urlparse(route.request.url).path.lstrip('/')).resolve()
        if not path.is_relative_to(dist) or not path.is_file():
            errors.append(str(path))
            return route.abort()
        return route.fulfill(path=path)
    p.route('http://baku.test/**',serve)
    p.goto('http://baku.test/compare.html#approach')
    assert p.locator('nav button:visible').count()==8
    assert p.locator('#stage .new').text_content().startswith('V7')
    assert p.evaluate("[...document.images].every(i=>i.complete&&i.naturalWidth>0)")
    for w,h in [(1360,820),(390,844),(320,670),(844,390)]:
        p.set_viewport_size({'width':w,'height':h})
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), w
        for group,version in [(0,2),(1,4),(2,7)]:
            p.locator('#chapters button').nth(2-group).click()
            assert p.locator('#stage .new').text_content().startswith('V'+str(version))
            for target in p.locator('nav button:visible').all():
                target.click()
                name=target.get_attribute('data-id')
                assert p.url.endswith('#'+name)
                assert p.locator('.shot:visible').get_attribute('data-id')==name
                url=parse_qs(urlparse(p.locator('#replay').get_attribute('href')).query)
                assert all(key in url for key in ('t','driver','camera'))
                if group==2:assert url['driver']==['3'] and url['pip']==['0']
        p.locator('[data-id="approach"]:is(button)').click()
        for state in [0,100,50]:
            p.locator('[data-at="'+str(state)+'"]').click()
            assert int(p.locator('#split').input_value())==state
            assert p.locator('#stage .old').is_visible()==(state>0)
            assert p.locator('#stage .new').is_visible()==(state<100)
        p.locator('#split').focus()
        p.keyboard.press('ArrowLeft')
        assert p.locator('#split').input_value()=='49'
        p.keyboard.press('ArrowRight')
        p.evaluate('window.scrollTo(0,0)')
        p.screenshot(path=str(out/('compare-'+str(w)+'.jpg')),type='jpeg',quality=93)
        print(w,h,'all 16 chapters and deep links, presets, keyboard and width passed')
    b.close()
    assert not errors,errors
