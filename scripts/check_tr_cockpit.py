"""Reproduce the #63 cockpit at 42:31, with full WebGL and real media. Allow only the F1 Team Radio media host."""
from pathlib import Path
import sys
import json
import shutil
from time import monotonic
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
dist = root/'dist'
data = json.loads((root/'src/radio-data.json').read_text())
reference = next(row for row in data['clips'] if row['clock']=='15:47:56')
recording = data['source']+reference['file']
errors,requested,responses = [],[],[]
start = monotonic()


def log(*args):
    print(round(monotonic()-start,2),*args,flush=True)


def serve(route):
    url = route.request.url
    if url.startswith(data['source']):
        requested.append(url)
        return route.continue_()
    path = (dist/(urlparse(url).path.lstrip('/') or 'index.html')).resolve()
    if url.startswith('http://baku.test/') and path.is_relative_to(dist) and path.is_file():
        return route.fulfill(path=path)
    errors.append(url[:100])
    route.abort()


with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    p=b.new_page(viewport={'width':1366,'height':768})
    p.set_default_timeout(180000)
    p.on('console',lambda m: log('player',m.text[:280]) if m.text.startswith('TR ') or m.type=='error' else None)
    p.on('pageerror',lambda e:(errors.append(str(e)),log('error',str(e))))
    p.on('response',lambda r: responses.append(r.status) if r.url.startswith(data['source']) else None)
    p.route('**/*',serve)
    out=root/'captures'
    out.mkdir(exist_ok=True)
    p.goto('http://baku.test/?driver=63&camera=cockpit&t=2551&quality=low')
    p.wait_for_function("document.documentElement.dataset.carReady==='63' && document.querySelector('#app.ready')")
    p.evaluate("""() => {
      const play = HTMLMediaElement.prototype.play
      window.historyTR=[]
      HTMLMediaElement.prototype.play = function(...args) {
        if(this.src.includes('/TeamRadio/')) window.historyTR.push(this)
        return play.apply(this,args)
      }
    }""")
    read="""() => ({ t:document.querySelector('#seek').valueAsNumber,
      channel:document.querySelector('#radio').dataset.channel,
      current:historyTR.at(-1)?.currentTime,n:historyTR.length,
      decodedBytes:historyTR.at(-1)?.webkitAudioDecodedByteCount,
      playing:historyTR.filter(a=>!a.paused && !a.muted && a.volume>0 && !a.ended).length,
      volume:historyTR.at(-1)?.volume, caption:document.querySelector('#trHud').innerText })"""
    log('before playback',p.evaluate(read))
    assert p.locator('#trHud').is_hidden() and not p.locator('#trNext').count()
    assert not requested and not p.locator('#trArchive').count()
    p.screenshot(path=out/'V12-idle.jpg', type='jpeg',quality=94)
    p.keyboard.press('r')
    p.wait_for_selector('#trArchive')
    assert p.locator('[data-primary]').get_attribute('title')=='在比赛画面播放'
    p.screenshot(path=out/'V12-rus-panel.jpg', type='jpeg',quality=94)
    log('click primary')
    # In slow CI use the same audio-only option as check_tr_live. The first
    # frame, idle view, and panel above always use the production WebGL renderer.
    if '--audio-only' in sys.argv:
        p.evaluate("""() => {
          const proto = WebGL2RenderingContext.prototype
          for (const key of ['drawElements','drawArrays','drawArraysInstanced','drawElementsInstanced'])
            proto[key] = () => {}
        }""")
    p.evaluate('window.readTR = ' + read)
    p.evaluate("""() => {
        const snapshot=window.readTR
        const hud=document.querySelector('#trHud')
        let lastState=''
        const probe=()=> {
          const info=snapshot()
          const state=hud.querySelector('button')?.dataset.speaker ?? 'waiting'
          if(state!==lastState){
              lastState=state
              console.log('TR',state,JSON.stringify(info))
          }
          const speaker=hud.querySelector('button')?.dataset.speaker
          if(!window.firstAudio && info.playing && hud.querySelector('button')?.dataset.playing==='true') {
            window.firstAudio=info;console.log('TR audio',JSON.stringify(info))
          }
          if(!window.spoken && info.playing && speaker==='RUS' && hud.querySelector('button')?.dataset.playing==='true' &&
             document.querySelector('#drawer').hidden && !hud.hidden) {
             window.spoken=info;console.log('TR spoken',JSON.stringify(info))
          }
        }
        new MutationObserver(probe).observe(hud, {subtree:true,childList:true,attributes:true})
        setInterval(probe,100)
    }""")
    p.locator('[data-primary]').click(timeout=30000)
    log("click complete")
    try:
        p.wait_for_function("window.spoken",timeout=30000,polling=100)
    except Exception:
        log('media check failed',responses,p.evaluate(read))
        raise
    v=p.evaluate("window.spoken")
    log('speaking',v)
    if '--audio-only' not in sys.argv:
        p.screenshot(path=out/'V12-panel-live.jpg',type='jpeg',quality=94)
    assert v['channel']=='63' and v['playing']==1 and 'RUSSELL' in v['caption'] and v['volume']==1
    assert v['t']>=2644.93 and v['t']<2660.1 and v['n']==1
    assert set(requested)=={recording} and any(i in (200,206) for i in responses)
    assert p.locator('#cameraName').inner_text() == '驾驶舱'
    assert not p.locator('#trArchive').count() and not errors, errors
    log('PASS #63 42:31 → live playback, audio, HUD caption',responses)
    if '--audio-only' in sys.argv:
        p.keyboard.press('Space')
        p.keyboard.press('r')
        p.locator('#trTime').fill('44:09')
        p.locator('#trTime').press('Enter')
        p.wait_for_function("historyTR.length===2 && historyTR.at(-1).currentTime>0.12")
        assert p.locator('#drawer').is_hidden() and p.locator('#cameraName').inner_text() == '驾驶舱'
        p.keyboard.press('Space')
        def go_to_before():
            p.evaluate("""() => {const el=document.querySelector('#seek');el.value=2551;el.dispatchEvent(new Event('input'))}""")
            p.wait_for_function("!document.querySelector('#trNext') && document.querySelector('#trHud').hidden")
        go_to_before()
        p.locator('#radio').click()
        p.wait_for_function("historyTR.length===3 && historyTR.at(-1).currentTime>0.12")
        assert p.locator('#drawer').is_hidden()
        log('focus after TR',p.evaluate('document.activeElement.parentElement.id'))
        assert p.evaluate("document.activeElement.id !== 'radio'")
        p.keyboard.press('Space')
        log('space',p.evaluate(read))
        assert p.evaluate('historyTR.at(-1).paused && historyTR.length===3')
        go_to_before()
        mark=p.locator('#trMarks i').first.bounding_box()
        x,y=mark['x']+mark['width']/2,mark['y']+mark['height']/2
        p.mouse.move(x,y)
        assert 'TR · RUS' in p.locator('#tip').inner_text()
        p.mouse.down()
        p.mouse.move(x+21,y+8,steps=4)
        p.mouse.up()
        p.wait_for_function("document.querySelector('#seek').valueAsNumber>2661")
        log('after normal drag',p.evaluate(read))
        assert p.evaluate("historyTR.length===3")
        go_to_before()
        p.mouse.click(x,y)
        p.wait_for_function("historyTR.length===4 && historyTR.at(-1).currentTime>2.1 && !document.querySelector('#trHud').hidden")
        assert p.evaluate(read)['playing']==1
        assert p.locator('#drawer').is_hidden()
        log('PASS time entry, bottom TR, drag across marker, click marker')
        assert not errors,errors
    b.close()
