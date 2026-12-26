"""Check the #63 direct link at 44:04.930, with full WebGL and real media. Allow only the F1 Team Radio media host."""
from pathlib import Path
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
    p=b.new_page(viewport={'width':940,'height':554})
    p.set_default_timeout(180000)
    p.on('console',lambda m: log('player',m.text[:280]) if m.text.startswith('TR ') or m.type=='error' else None)
    p.on('pageerror',lambda e:(errors.append(str(e)),log('error',str(e))))
    p.on('response',lambda r: responses.append(r.status) if r.url.startswith(data['source']) else None)
    p.route('**/*',serve)
    out=root/'captures'
    out.mkdir(exist_ok=True)
    p.goto('http://baku.test/?driver=63&camera=cockpit&t=2644.93&quality=low&pip=0')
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
          if(!window.spoken && info.playing && ['RUS','工程师'].includes(speaker) && hud.querySelector('button')?.dataset.playing==='true' &&
             document.querySelector('#drawer').hidden && !hud.hidden) {
             window.spoken=info;console.log('TR spoken',JSON.stringify(info))
             hud.querySelector('button').click()
          }
        }
        new MutationObserver(probe).observe(hud, {subtree:true,childList:true,attributes:true})
        setInterval(probe,100)
    }""")
    log('ready',p.evaluate(read))
    assert not requested and p.locator('#drawer').is_hidden()
    assert p.locator('#trHud').is_hidden() and not p.locator('#trNext').count()
    p.locator('#play').click(timeout=65000)
    log("click complete")
    try:
        p.wait_for_function("window.spoken",timeout=70000,polling=100)
    except Exception:
        log('media check failed',responses,p.evaluate(read))
        raise
    v=p.evaluate("window.spoken")
    log('speaking',v)
    assert p.locator('#trHud').is_hidden() and p.evaluate("historyTR.at(-1).paused")
    assert any(a <= v['current'] < b for a,b in reference['speech'])
    assert v['channel']=='63' and v['playing']==1 and 'RUSSELL' in v['caption'] and v['volume']==1
    assert v['decodedBytes'] is None or v['decodedBytes']>0
    assert v['t']>=2644.93 and v['t']<2660.1 and v['n']==1
    assert set(requested)=={recording} and any(i in (200,206) for i in responses)
    assert p.locator('#cameraName').inner_text() == '驾驶舱'
    assert not p.locator('#trArchive').count() and not errors, errors
    log('PASS #63 deep link → live WebGL race, audio, HUD caption',responses)
    b.close()
