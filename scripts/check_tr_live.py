"""Play from the real transport without opening TR. Allow only the F1 Team Radio media host."""
from pathlib import Path
import json
import shutil
from time import monotonic
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
dist = root/'dist'
data = json.loads((root/'src/radio-data.json').read_text())
reference = next(row for row in data['clips'] if row['clock']=='15:52:38')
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
    p=b.new_page(viewport={'width':1000,'height':625})
    p.set_default_timeout(180000)
    p.on('pageerror',lambda e:(errors.append(str(e)),log('error',str(e))))
    p.on('response',lambda r: responses.append(r.status) if r.url.startswith(data['source']) else None)
    p.route('**/*',serve)
    p.goto('http://baku.test/?driver=63&camera=tv&t=2956.50&pip=0&quality=low')
    p.wait_for_function("document.documentElement.dataset.carReady==='63' && document.querySelector('#app.ready')")
    # Like check_audio.py --audio-only, skip GPU submission after frame one.
    # The playback clock, DOM, motion, media elements and Web Audio are unmodified.
    p.evaluate("""() => {
      const proto = WebGL2RenderingContext.prototype
      for (const key of ['drawElements','drawArrays','drawArraysInstanced','drawElementsInstanced'])
        proto[key] = () => {}
      const setGain = AudioParam.prototype.setTargetAtTime
      window.mixes=[]
      AudioParam.prototype.setTargetAtTime=function(level,at,smooth) {
        if([.022,.065].includes(smooth)) mixes.push({level,at,smooth})
        return setGain.apply(this,arguments)
      }
      const play = HTMLMediaElement.prototype.play
      window.historyTR=[]
      HTMLMediaElement.prototype.play = function(...args) {
        if(this.src.includes('/TeamRadio/')) window.historyTR.push(this)
        return play.apply(this,args)
      }
    }""")
    assert not requested and not p.locator('#trArchive').count()
    read="""() => ({ t:document.querySelector('#seek').valueAsNumber,
      channel:document.querySelector('#radio').dataset.channel,
      current:historyTR.at(-1)?.currentTime, n:historyTR.length,
      playing:historyTR.filter(a=>!a.paused && !a.muted && a.volume>0 && !a.ended).length,
      volume:historyTR.at(-1)?.volume, caption:document.querySelector('#trHud').innerText })"""
    log('before playback',p.evaluate(read))
    p.keyboard.press('Space')
    p.wait_for_function("historyTR.length===1 && historyTR[0].currentTime>0.1 && !historyTR[0].paused",timeout=35000)
    p.wait_for_function("document.querySelector('#trHud').innerText.includes('软胎')",timeout=16000)
    v=p.evaluate(read)
    log('TV #63 heard #3',v)
    assert v['channel']=='tv' and v['playing']==1 and v['volume']==1 and 'VERSTAPPEN' in v['caption']
    gains=p.evaluate('mixes')
    normal=next(g['level'] for g in gains if g['smooth']==.065)
    reduced=next(g['level'] for g in gains if g['smooth']==.022)
    assert abs(reduced/normal-.09)<.001,(normal,reduced)
    log('HTML media volume / original and ducked engine gains',v['volume'],normal,reduced)
    assert set(requested)=={recording} and any(i in (200,206) for i in responses)
    p.keyboard.press('3')
    v=p.evaluate(read)
    log('cut to #63 T-cam',v)
    assert v['channel']=='63' and v['playing']==0 and p.locator('#trHud').is_hidden()
    assert p.evaluate('mixes.at(-1).smooth===.065')
    p.keyboard.press('Space')
    p.evaluate("""t=>{
      document.querySelector('#ranking .row[data-n="3"]').click()
      const slider=document.querySelector('#seek')
      slider.value=t
      slider.dispatchEvent(new Event('input'))
    }""",reference['recorded']-2.3)
    p.wait_for_function("document.documentElement.dataset.carReady==='3'")
    p.keyboard.press('Space')
    p.wait_for_function("historyTR.length>=2 && historyTR.at(-1).currentTime>2.6 && !document.querySelector('#trHud').hidden && !historyTR.at(-1).paused",timeout=30000)
    v=p.evaluate(read)
    log('driver #3 heard #3',v)
    assert v['channel']=='3' and v['playing']==1 and v['volume']==1 and 'VERSTAPPEN' in v['caption']
    p.keyboard.press('7')
    v=p.evaluate(read)
    assert v['channel']=='tv' and v['playing']==0
    assert not p.locator('#trArchive').count() and not errors, errors
    assert all(u==recording for u in requested)
    log('PASS live audio, TV → driver → TV, never opened the archive',responses)
    p.keyboard.press('Space')
    russell = next(c for c in data['clips'] if c['clock']=='15:47:56')
    p.keyboard.press('1')
    p.evaluate("""t=>{
      document.querySelector('#ranking .row[data-n="63"]').click()
      const slider=document.querySelector('#seek')
      slider.value=t
      slider.dispatchEvent(new Event('input'))
    }""",russell['recorded']-3.5)
    p.wait_for_function("document.documentElement.dataset.carReady==='63' && !document.querySelector('#trNext')")
    assert not p.locator('#trNext').count() and p.locator('#trHud').is_hidden()
    p.keyboard.press('Space')
    p.wait_for_function("""document.querySelector('#trHud').innerText.includes('检查轮胎')
        && historyTR.at(-1)?.currentTime>2 && !historyTR.at(-1).paused""",timeout=23000)
    v=p.evaluate(read)
    log('automatic RUS', v)
    assert v['channel']=='63' and v['playing']==1 and v['volume']==1
    assert abs(v['t']-russell['recorded']-v['current'])<.7
    assert requested[-1]==data['source']+russell['file']
    assert not p.locator('#trArchive').count() and not errors,errors
    log('PASS automatic cockpit playback across 44:04.930',responses)
    b.close()
