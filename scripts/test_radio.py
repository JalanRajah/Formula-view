"""Exercise the shipped TeamRadio module with real media. No preview server."""
import json
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
data = json.loads((root/'src/radio-data.json').read_text())
clips = data['clips']
race = json.loads((root/'public/data/race.json').read_text())
errors = []
replies = []
keys = set()
block = False


def prepare(route):
    if route.request.url == 'http://baku.test/':
        return route.fulfill(content_type='text/html', body="""
        <!doctype html><meta charset="utf-8"><div id="hud">
        <div id="trMarks"></div><aside id="trHud" hidden></aside>
        <button id="radio">TR</button>
        <section class="analytics" id="drawer"><div id="trArchive"></div></section>
        </div>""")
    if route.request.url.startswith(data['source']):
        keys.add(route.request.url.split('/')[-1])
        return route.abort() if block else route.continue_()
    errors.append(route.request.url)
    route.abort()


with TemporaryDirectory() as tmp, sync_playwright() as pw:
    script = Path(tmp)/'test.js'
    subprocess.run([root/'node_modules/.bin/esbuild','--bundle','--loader=ts','--format=iife',
                    '--outfile='+str(script)], cwd=root, check=True, text=True,
        input="""
        import {TeamRadio} from './src/radio'
        const mix = window.mix = { volume:.46, radio:1, enabled:true, duck(v){ this.ducked=v } }
        const tr = window.tr = new TeamRadio(window.race, mix, {
          message: text=>window.message=text, unmute:()=>{mix.enabled=true;mix.volume=.46;mix.radio=1},
          pause:()=> tr.pause(), open:()=>tr.attach(document.querySelector('#trArchive')),
          watch:(n,t,tv)=>{window.watch=[n,t,tv];tr.detach();tr.reset();tr.resume(t,1,n,tv?'tv':'tcam')}
        })
        window.openTR = () => tr.attach(document.querySelector('#trArchive'))
        document.getElementById('radio').onclick = () => tr.playOnScreen()
        tr.update(0,false,1,3,'tv')
        """)
    b = pw.chromium.launch(executable_path=shutil.which("chromium"))
    p = b.new_page()
    p.set_default_timeout(18000)
    p.route('**/*', prepare)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('response', lambda r: replies.append((r.status, r.headers.get('content-type'))) if r.url.startswith(data['source']) else None)
    p.goto('http://baku.test/')
    p.evaluate("r=>window.race=r",race)
    p.evaluate("""localStorage.setItem('baku26.tr.v1',JSON.stringify({mode:'all',language:'zh'}))""")
    p.add_script_tag(path=script)
    ev, wait, click = p.evaluate, p.wait_for_function, p.click
    # No archive, manual selection, or click on the radio is needed.
    assert not keys and not p.locator('#trNext').count()
    # Exercise the exact boundaries of every in-race voice window on both
    # clocks. Use caption-only playback to avoid any network or timer jitter.
    count=ev("""clips => {
      const hud=document.querySelector('#trHud')
      let n=0
      mix.enabled=false
      for(const c of clips.filter(c=>c.at>=0 && c.at<race.duration)){
        for(const tv of c.coverage?[false,true]:[false]){
          const mode=tv?'tv':'cockpit',at=tv?c.at:c.recorded
          const check=(offset,playing,visible) => {
            tr.update(at+offset,playing,1,tv?63:c.n,mode)
            if (!hud.hidden!==visible || hud.childElementCount!==Number(visible))
              throw Error(c.file+' '+mode+' @'+offset+' expected visible='+visible)
            if(visible && (!hud.querySelector('.tr-meter path') || !hud.querySelector('svg[data-team-mark]') ||
                !hud.querySelector('.tr-quote').innerText.includes('“') || hud.querySelector('time,.tr-state,.tr-wave')))
              throw Error('Broadcast graphic incomplete '+c.file)
            n++
          }
          for(const [a,b] of c.speech) {
            check(a-.025,true,false)
            check(a+.01,true,true)
            check(a+.01,false,false)
            check(b-.01,true,true)
            check(b+.01,true,false)
          }
        }
      }
      tr.reset()
      mix.enabled=true
      return n
    }""",clips)
    assert count>=185 and not keys
    print('PASS',count,'speech boundary and pause states in driver and TV modes',flush=True)
    ev("tr.resume(2956,1,63,'tv')")
    wait("tr.queued && tr.queued.audio.readyState >= 2")
    assert ev("tr.queued.clip.n===3 && !tr.current && !mix.ducked")
    ev("window.preloaded=tr.queued.audio;tr.update(2964,true,1,63,'tv')")
    wait("tr.audio && tr.audio.currentTime>3 && mix.ducked")
    assert ev("tr.audio===preloaded && tr.current.n===3 && tr.audio.currentTime<5 && !tr.archive")
    assert '软胎' in p.inner_text('#trHud') and 'VERSTAPPEN' in p.inner_text('#trHud')
    assert ev('tr.audio.volume===1 && !tr.audio.muted')
    assert p.locator('#trHud button').get_attribute('data-speaker')=='VER'
    meter=p.locator('#trHud .tr-meter path').get_attribute('d')
    wait("document.querySelector('#trHud .tr-meter path')?.getAttribute('d')!=="+json.dumps(meter))
    ev("tr.update(2964.2,true,1,81,'tv')")
    assert ev("tr.audio===preloaded && !tr.audio.paused")
    ev("tr.update(2964.2,true,1,81,'tcam')")
    assert ev("preloaded.paused && !tr.audio && !tr.current && !mix.ducked")
    ev("tr.update(2964.2,true,1,3,'tcam')")
    assert ev("!tr.current && !tr.audio")  # recorded earlier, no second airing
    ev("tr.update(2930,true,1,3,'tcam')")
    wait('tr.audio && tr.audio.currentTime>3 && mix.ducked')
    assert ev("tr.current.n===3 && tr.position>3 && tr.position<3.2")
    ev("window.driverAudio=tr.audio;tr.update(2930.2,true,1,3,'cockpit')")
    assert ev('driverAudio===tr.audio && mix.ducked')
    ev("tr.update(2930.3,true,1,63,'cockpit')")
    assert ev("driverAudio.paused && !tr.audio && !mix.ducked")
    ev("tr.update(963,true,1,81,'drone')")
    wait('tr.audio && mix.ducked')
    assert '15 号弯' in p.inner_text('#trHud')
    ev("tr.update(963,true,1,81,'tv');tr.update(978,true,1,81,'tv')")
    assert ev("!tr.audio && !tr.current && !mix.ducked")
    ev("tr.update(0,false,1,3,'tv');openTR()")
    assert p.locator('.tr-item').count()==31
    assert p.locator('#trMarks i').count()==14
    print('PASS TV on another driver, warmup, immediate cut, sticky onboard, no duplicate playback, alternate clocks',flush=True)
    assert p.locator('.tr-item [data-watch]').count() == 23
    assert p.locator('.tr-section').all_inner_texts()[0].startswith('赛前')
    p.select_option('#trPilot', '3')
    assert p.locator('.tr-item').count() == 4
    click('.tr-item [data-listen="18"]')
    wait('tr.audio && tr.audio.currentTime > 0.15 && mix.ducked')
    print('Chromium media', replies, ev('[tr.audio.duration,tr.audio.currentTime,tr.audio.volume]'),flush=True)
    assert any(code in (200,206) and 'audio' in kind for code,kind in replies)
    click('.tr-wave-row button')
    assert ev('tr.audio.paused && !mix.ducked && !tr.playing')
    ev("""()=>{const i=document.querySelector('.tr-player input');i.value=6.1;i.dispatchEvent(new Event('input'))}""")
    assert '风险' in p.inner_text('.tr-caption')
    click('[data-lang=en]')
    assert 'risk' in p.inner_text('.tr-caption')
    click('[data-lang=off]')
    assert not p.locator('.tr-caption').is_visible()
    click('[data-lang=zh]')
    click('.tr-wave-row button')
    wait('tr.audio.currentTime>6.15 && mix.ducked')
    ev("mix.enabled=false;tr.mix()")
    assert ev('tr.audio.muted && !mix.ducked')
    ev("mix.enabled=true;mix.radio=.5;tr.mix()")
    assert ev('!tr.audio.muted && tr.audio.volume === .5')
    ev('mix.radio=1;tr.mix()')
    click('[data-transcript]')
    assert p.locator('#trLines button').count() == 3
    click('#trLines button:first-child')
    wait("tr.audio && tr.audio.currentTime >= 2.22 && tr.audio.currentTime < 5")
    assert "软胎" in p.inner_text('.tr-caption')
    click('[data-transcript]')
    click('.tr-item [data-listen="28"]')
    wait('tr.audio.currentTime>0.03 && mix.ducked')
    assert ev("tr.t === 0 && !tr.playing && tr.current.clock === '16:43:34'")
    p.select_option('#trPilot', '0')
    click('.tr-item [data-listen="1"]')
    wait("tr.audio.currentTime>0.03 && mix.ducked")
    ev("tr.detach()")
    assert ev('!tr.audio && !mix.ducked && tr.t===0')
    ev('openTR()')
    click('[data-mode=off]')
    ev("tr.update(2964,true,1,3,'tv')")
    assert ev('!tr.current && !tr.audio')
    click('[data-mode=auto]')
    wait('tr.audio && tr.audio.currentTime>3 && mix.ducked')
    assert '软胎' in p.inner_text('#trHud')
    ev("tr.update(2964,true,1,63,'long')")
    assert ev('!tr.audio && !mix.ducked')
    ev("tr.update(2964,true,1,63,'tv')")
    wait('tr.audio && mix.ducked')
    ev("tr.update(2966,true,2,63,'tv')")
    assert ev("tr.audio.playbackRate === 2 && tr.audio.preservesPitch")
    ev("tr.update(2967,true,4,63,'tv')")
    assert ev("tr.audio.paused && !mix.ducked") and '仅字幕' in p.locator('#trHud button').get_attribute('title')
    ev("tr.update(2973,true,1,63,'tv')")
    assert ev('!tr.audio && document.querySelector("#trHud").hidden')
    click('[data-mode=off]')
    click('.tr-item [data-watch="22"]')
    assert ev('watch') == [63, clips[22]['at'], True]
    wait("tr.audio && tr.audio.currentTime>0.01 && mix.ducked")
    assert ev('tr.current.n === 10 && tr.playing')
    ev("tr.reset();tr.update(0,false,1,81,'tv');openTR()")
    click('[data-mode=auto]')
    click('.tr-item [data-watch="6"]')
    assert ev('watch') == [81,clips[6]['recorded'],False]
    wait('tr.audio && mix.ducked')
    ev("tr.reset();tr.update(0,false,1,16,'cockpit');openTR()")
    assert ev('!tr.playlist.length && !tr.current')
    assert '没有公开' in p.inner_text('.tr-player')
    ev("tr.detach();tr.reset();tr.update(2551,false,1,63,'cockpit')")
    assert not p.locator('#trNext').count() and p.locator('#trHud').is_hidden()
    ev('openTR()')
    assert '44:05' in p.inner_text('#trFind')
    assert p.locator('.tr-wave-row [data-primary]').get_attribute('title')=='在比赛画面播放'
    click('.tr-wave-row [data-primary]')
    assert ev('watch') == [63,2644.93,False] and ev('!tr.archive && tr.playing')
    wait("tr.audio && tr.audio.currentTime>0.09")
    assert ev("mix.ducked && tr.audio.volume===1") and p.locator('#trHud').is_hidden()
    wait("tr.audio && tr.audio.currentTime>2.03 && !document.querySelector('#trHud').hidden && mix.ducked && tr.audio.volume===1")
    assert '帮我检查轮胎' in p.inner_text('#trHud')
    click('#trHud button')
    assert ev('!tr.playing && tr.audio.paused && !mix.ducked') and p.locator('#trHud').is_hidden()
    ev("tr.resume(2647.39,1,63,'cockpit')")
    wait("tr.audio && mix.ducked && tr.audio.currentTime>=2.4")
    assert p.locator('#trHud button').get_attribute('data-speaker')=='RUS'
    ev("mix.volume=.23;tr.mix()")
    assert ev("tr.audio.volume===.5")
    ev("mix.volume=.46;mix.radio=0;tr.mix()")
    assert ev("tr.audio.paused && tr.audio.muted && !mix.ducked")
    ev("mix.radio=1;tr.mix()")
    wait("tr.audio && mix.ducked && tr.audio.volume===1")
    ev("tr.pause();openTR()")
    p.fill('#trTime','44:61')
    assert p.locator('#trFind').is_disabled()
    p.fill('#trTime','1:26:16')
    assert '1:26:16' in p.inner_text('#trFind')
    p.press('#trTime','Enter')
    assert ev('watch')==[63,5175.93,False] and ev('tr.playing && !tr.archive')
    ev('tr.step(-1)')
    assert ev('watch')==[63,2644.93,False]
    ev('tr.step(1)')
    assert ev('watch')==[63,5175.93,False]
    ev("tr.reset();tr.update(2551,false,1,63,'cockpit');mix.enabled=false")
    click('#radio')
    assert p.locator('#trHud').is_hidden()
    ev("tr.update(2647.52,true,1,63,'cockpit')")
    assert '开启声音' in p.locator('#trHud button').get_attribute('title')
    click('#trHud button')
    wait('tr.audio && mix.ducked')
    assert ev('mix.enabled && !tr.audio.muted && tr.playing')
    ev("tr.reset();tr.update(2956,false,1,63,'tv');tr.playOnScreen()")
    assert ev('watch')==[63,2960.853,True] and ev('tr.current.n===3 && tr.playing')
    ev("tr.reset();tr.update(0,false,1,16,'cockpit');openTR()")
    print('PASS 42:31 → Russell 44:04.930, HUD play/pause, muted recovery, clock input and channel jumps',flush=True)
    ev("tr.detach();tr.reset();tr.resume(2551,1,63,'cockpit')")
    assert ev('tr.advance(2551,110,1)===2644.93')
    # The first animation frame on software WebGL can cost more than 15s.
    assert ev("tr.playOnScreen(); tr.advance(2644.93,23.299,1)===2644.93 && tr.requested")
    wait('tr.audio && mix.ducked && tr.audio.currentTime>0.05')
    assert ev("Math.abs(tr.advance(2644.93,18,1)-2644.93-tr.audio.currentTime)<.1")
    assert ev("tr.advance(2644.93,2,4)===2652.93")
    ev("tr.halt();tr.reset();tr.update(2551,false,1,63,'cockpit')")
    assert ev('''() => {
      tr.playOnScreen()
      let t=2644.93
      for (let i=0;i<25;i++) t=tr.advance(t,0.25,1)
      return t>2644.93 && tr.failed && !tr.requested && !mix.ducked
    }''')
    ev("tr.reset();tr.update(0,false,1,16,'cockpit');openTR()")
    print('PASS cold startup, late frames, media clock, timeout to captions, fast playback')
    block=True
    ev("tr.resume(431.5,1,81,'tv')")
    wait("tr.failed && !mix.ducked")
    assert '红牛' in p.inner_text('#trHud')
    assert '未能加载' in p.locator('#trHud button').get_attribute('title')
    assert p.locator('.tr-foot a:not(.tr-proof)').get_attribute('href') == data['source']+clips[4]['file']
    assert p.locator('.tr-proof').get_attribute('href') == clips[4]['coverage']
    click('[data-transcript]')
    assert '攻击范围' in p.inner_text('#trLines')
    assert not errors,errors
    print('PASS 31 entries, 23 replay links, listen/seek/resume, pre/post, bilingual, mute, follow, rate, duck, DNF, offline fallback')
    b.close()
