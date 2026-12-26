"""Check real toolbar and radio panel across viewport breakpoints without WebGL."""
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
import shutil
import subprocess
import json
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
out = root/'captures'
out.mkdir(exist_ok=True)
css = next((root/'dist/assets').glob('index-*.css'))
errors = []


def serve(route):
    target = urlparse(route.request.url).path.lstrip('/')
    if not target:
        return route.fulfill(content_type="text/html",body="""<!doctype html><meta charset="utf-8">
        <div id="app" class="ready"><section id="hud" class="inspect">
        <aside id="trHud" hidden></aside><div id="toolbar"></div>
        <section id="drawer" class="analytics"><header></header><div class="list" id="race-data">
        <div class="subnav"><button>焦点</button><button>位置变化</button><button>维修区</button><button>赛会</button><button aria-pressed="true">TR 无线电</button></div>
        <section id="trArchive"></section></div></section></section></div>""")
    f = (root/'dist'/target).resolve()
    if f.is_relative_to(root/'dist/assets') and f.is_file():
        return route.fulfill(path=f)
    route.abort()


with TemporaryDirectory() as tmp, sync_playwright() as pw:
    js=Path(tmp)/'hud.js'
    subprocess.run([root/'node_modules/.bin/esbuild','--bundle','--log-level=error','--format=iife','--loader=ts',
        '--define:process.env.NODE_ENV="production"','--outfile='+str(js)],cwd=root,check=True,text=True,input="""
        import { mountTransportControls } from './src/transport-controls'
        import { transportHTML } from './src/transport'
        import { TeamRadio } from './src/radio'
        import { icon } from './src/icons'
        const get=id=>document.getElementById(id)
        get('toolbar').innerHTML=transportHTML(window.race)
        mountTransportControls(get('transport'))
        get('cameraName').textContent='赛道全景'
        get('cameraIcon').innerHTML=icon('Map')
        get('mute').innerHTML=icon('Volume2')
        get('play').innerHTML=icon('Play')
        get('time').textContent='49:24'
        get('rate').textContent='1×'
        const tr = window.tr = new TeamRadio(window.race, {volume:.46, enabled:true, radio:1,duck(){}}, {})
        tr.update(2964,false,1,63,'tv')
        tr.attach(get('trArchive'))
        """)
    b = pw.chromium.launch(executable_path=shutil.which('chromium'), args=['--enable-unsafe-swiftshader'])
    p = b.new_page(offline=True, reduced_motion='reduce')
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.route('**/*', serve)
    p.goto('http://baku.test/')
    p.evaluate('d=>window.race=d',json.loads((root/'public/data/race.json').read_text()))
    p.add_style_tag(url='http://baku.test/assets/'+css.name)
    p.add_script_tag(path=js)
    p.evaluate("document.fonts.ready")
    for width in (320,350,375,390,430,484,540,600,640,667,668,720,760,800,920,1000,1101,1200,1400,1920):
        p.set_viewport_size({'width':width,'height':844})
        p.wait_for_timeout(90)
        issues = p.evaluate("""() => {
            const q=s=>document.querySelector(s), bounds=el=>el.getBoundingClientRect()
            const track=bounds(q('#scrub'))
            const issues=[]
            if(track.width <110)issues.push(['track',track.width])
            for(const btn of document.querySelectorAll('.replay-controls button, .tr-item button, .tr-player button, .tr-seek button, #trTime, #trPilot')) {
              const r=bounds(btn)
              if((r.left<-.5 || r.right>innerWidth+.5) && r.width)issues.push([btn.id||btn.className,r.left,r.right])
            }
            for(const el of document.querySelectorAll('.tr-player, .tr-foot, .tr-list, .tr-settings, .tr-seek')) {
                if(el.scrollWidth>el.clientWidth+1)issues.push([el.className,el.scrollWidth,el.clientWidth])
            }
            return issues
        }""")
        if issues:
            errors.append([width,issues[:4]])
        if width in (320,390,760):
            p.screenshot(path=out/f'test-layout-{width}.jpg',type='jpeg',quality=90)
    p.evaluate("""()=>{
        tr.detach()
        document.querySelector('#drawer').hidden=true
        document.querySelector('#hud').classList.remove('inspect')
        tr.sound.enabled=false
    }""")
    p.emulate_media(reduced_motion='no-preference')
    clips=json.loads((root/'src/radio-data.json').read_text())['clips'][4:27]
    for width,height in [(320,568),(375,667),(390,844),(667,375),(844,390),(920,462),(1024,614),(1280,680),(1400,800),(1920,908)]:
        p.set_viewport_size({'width':width,'height':height})
        issues=p.evaluate("""clips=>{
          const issues=[]
          const radio=document.querySelector('#trHud')
          const limit=innerHeight-parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-h'))-87
          for(const lang of ['zh','en']){
            tr.language=lang
            for(const clip of clips) for(const [at] of clip.cues) {
              tr.update(clip.recorded+at+.012,true,1,clip.n,'cockpit')
              const r=radio.getBoundingClientRect()
              if(radio.hidden || r.left<0 || r.right>innerWidth+1 || r.top<0 || r.bottom>Math.min(innerHeight-100,limit+1))
                issues.push([clip.n,lang,r.top,r.bottom,limit])
              for(const el of radio.querySelectorAll('strong,.tr-brand span,.tr-brand svg,.tr-quote')){
                const box=el.getBoundingClientRect()
                if(box.left<r.left-1 || box.right>r.right+1)issues.push([clip.n,lang,el.tagName,box.left,box.right,r.left,r.right])
                if(el.scrollWidth>el.clientWidth+1)issues.push([clip.n,lang,el.className||el.tagName,el.scrollWidth,el.clientWidth])
              }
            }
          }
          return issues
        }""",clips)
        if issues:errors.append([width,height,len(issues),issues[:3]])
        if width in (390,667,1024,1920):
            for name,t,mode,driver,lang in [('ver',2964,'tv',63,'en'),('rus',2647.7,'cockpit',63,'zh'),('pit',2654.4,'cockpit',63,'zh')]:
                p.evaluate("([t,mode,n,lang])=>{tr.language=lang; tr.update(t,true,1,n,mode)}",[t,mode,driver,lang])
                p.wait_for_timeout(230)
                p.locator('#trHud').screenshot(path=out/f'tr-{name}-{width}.png')
    b.close()
    assert not errors, errors
    print('PASS 20 widths from 320 to 1920 px, race timeline and radio controls')
