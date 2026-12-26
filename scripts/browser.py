"""Browser integration checks. Pass --full to play continuously at either 32x or 64x."""

import argparse
import json
import shutil
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
RACE = json.loads((ROOT / "public/data/race.json").read_text())
OUT = ROOT / "captures"
OUT.mkdir(exist_ok=True)


def open_page(play, url, w=1280, h=720):
    browser = play.chromium.launch(
        executable_path=shutil.which("chromium"),
        args=["--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
    )
    page = browser.new_page(viewport={"width": w, "height": h})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    if url == "embedded":
        # Serve only the artifact over loopback. After this one document,
        # disconnect the browser and fail on any subresource request.
        server = ThreadingHTTPServer(
            ("127.0.0.1", 0),
            partial(SimpleHTTPRequestHandler, directory=str(ROOT / "media")),
        )
        Thread(target=server.serve_forever, daemon=True).start()
        addr = f"http://127.0.0.1:{server.server_port}/Baku-26.html"
        page.on(
            "request",
            lambda req: (
                errors.append("unexpected fetch " + req.url)
                if req.url.startswith("http") and req.url != addr
                else None
            ),
        )
        page.goto(addr,timeout=90000)
        page.context.set_offline(True)
        server.shutdown()
        server.server_close()
    else:
        page.goto(url)
    try:
        page.wait_for_function("document.querySelector('#app.ready')", timeout=90000)
    except Exception:
        print("Boot error", page.locator("body").inner_text()[:300], errors)
        raise
    return browser, page, errors


def seek(page, t):
    page.locator("#seek").evaluate(
        '(el,t)=>{el.value=t;el.dispatchEvent(new Event("input"))}', t
    )
    frame(page)


def frame(page):
    page.evaluate(
        "new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))"
    )


def capture(page, name):
    frame(page)
    page.screenshot(
        path=str(OUT / (name + ".jpg")),
        quality=93,
        animations="disabled",
        timeout=60000,
    )


def run(args):
    with sync_playwright() as play:
        b, p, errors = open_page(
            play, args.url, 1024 if args.full else 1280, 600 if args.full else 720
        )
        txt = lambda sel: p.locator(sel).inner_text()
        click = lambda sel: p.locator(sel).click(timeout=30000)
        key = p.keyboard.press
        print("Booted", args.url, "errors", errors, flush=True)
        if args.full:
            click("#enter")
            key("Space")
            click("#settings")
            click('[data-option="low"]')
            click("#rate")
            click(f'[data-option="{args.full_speed}"]')
            seek(p, 0)
            p.evaluate("""() => {
              window.playLog=[]
              const watch=new MutationObserver(()=>{
               const lap=document.querySelector('#lap b').textContent
               const t=Number(document.querySelector('#seek').value)
               const state=document.querySelector('#condition').textContent
               window.playLog.push([performance.now(),lap,t,state])
              })
              watch.observe(document.querySelector('#lap'), {childList:true})
            }""")
            print("Continuous playback starts", txt("#rate"), flush=True)
            key("Space")
            p.wait_for_function(
                """() => {
                    const bar = document.querySelector('#seek')
                    return bar.valueAsNumber === Number(bar.max)
                      && document.querySelectorAll('#drawer .result').length === 22
                }""",
                timeout=round(165000 * 64 / args.full_speed),
            )
            log = p.evaluate("window.playLog")
            laps = set(int(x[1]) for x in log)
            seen = [
                any(start <= x[2] <= end and x[3] == "安全车" for x in log)
                for start, end in RACE["sc"]
            ]
            print(
                "Continuous playback",
                len(log),
                "updates,",
                len(laps),
                "laps displayed",
                "SC",
                seen,
                "seconds",
                round((log[-1][0] - log[0][0]) / 1000, 2),
                flush=True,
            )
            assert all(seen) and laps == set(range(1, 52))
            assert all(a[2] <= b[2] for a, b in zip(log, log[1:]))
            assert "1:38:02.143" in txt("#drawer") and "+0.196" in txt("#drawer")
            (OUT / "continuous.json").write_text(json.dumps(log))
        else:
            # Inspect the actual synthesized stereo output in a parallel tap.
            p.evaluate("""() => {
              const connect=AudioNode.prototype.connect
              window.level=()=>{
                if(!window.meter)return 0
                const a=new Float32Array(meter.fftSize)
                meter.getFloatTimeDomainData(a)
                return Math.max(...a.map(Math.abs))
              }
              AudioNode.prototype.connect=function(to,...rest) {
                if(to===this.context.destination) {
                  window.meter=this.context.createAnalyser()
                  connect.call(this,meter)
                }
                return connect.call(this,to,...rest)
              }
            }""")
            capture(p, "welcome")
            click("#enter")
            frame(p)
            p.wait_for_function("window.level()>.0005", timeout=18000)
            print("Web Audio peak", p.evaluate("window.level()"), flush=True)
            assert p.locator("#mute svg").count() == 1
            key("m")
            p.wait_for_function("window.level()<.0001", timeout=5000)
            print("Muted while playing", p.evaluate("window.level()"), flush=True)
            key("Space")
            assert txt("#time") != "00:00:00" or p.locator("#seek").input_value() != "0"
            seek(p, 1.25)
            capture(p, "broadcast")
            assert p.locator("#ranking .row").count() == 22
            for d in RACE["drivers"]:
                p.locator('[data-n="' + str(d["n"]) + '"]').evaluate("el=>el.click()")
                frame(p)
                assert txt("#number") == str(d["n"])
            print("22 driver selections passed", flush=True)
            click('[data-n="3"]')
            seek(p, 5881)
            for k in "1234567890":
                key(k)
                capture(p, "mode" + k)
                print("camera", k, txt("#cameraName"), flush=True)
            key("6")
            seek(p, 3389.7)
            assert txt('[data-n="63"] .gap') == "PIT"
            assert txt("#condition") == "安全车"
            seek(p, 4188)
            assert "通过维修区" in txt("#notice")
            capture(p, "pit")
            click("#camera")
            click('[data-option="orbit"]')
            p.mouse.move(550, 310)
            p.mouse.down()
            p.mouse.move(640, 262, steps=3)
            p.mouse.up()
            key("o")
            frame(p)
            assert p.locator("#pip").is_visible()
            key("o")
            key("g")
            frame(p)
            assert "气温" in txt("#area")
            key("g")
            key("h")
            assert p.locator("#restore").is_visible()
            key("h")
            key("j")
            p.get_by_text("最后一圈", exact=True).filter(visible=True).first.click()
            frame(p)
            assert txt("#cameraName") == "车载" and txt("#number") == "3"
            key("d")
            for tab in ["positions", "laps", "compare", "events", "pits", "control", "tyres", "track", "result"]:
                click('[data-tab="' + tab + '"]')
                assert len(txt("#drawer .list")) > 50
            assert p.locator(".result").count() == 22
            click("#closeDrawer")
            click("#rate")
            click('[data-option="8"]')
            frame(p)  # Rate and telemetry update together on the next animation frame.
            assert txt("#rate") == "8×"
            seek(p, 5093)
            click('[data-n="18"]')
            frame(p)
            assert 870 < float(p.locator("#seek").input_value()) < 891.66
            box = p.locator("#seek").bounding_box()
            p.mouse.click(
                box["x"] + box["width"] * 0.391, box["y"] + 0.66 * box["height"]
            )
            frame(p)
            assert 2245 < float(p.locator("#seek").input_value()) < 2370
            seek(p, RACE["duration"])
            capture(p, "results")
            assert "10.704" in txt("#drawer") and p.locator(".result").count() == 22
            assert "Bortoleto" in p.locator(".result").nth(14).inner_text()
            click("#closeDrawer")
            click("#home")
            click("#last")
            frame(p)
            key("Space")
            assert txt("#cameraName") == "车载"
            p.set_viewport_size({"width": 390, "height": 844})
            capture(p, "mobile")
            assert p.locator("#play").is_visible()
            p.set_viewport_size({"width": 844, "height": 390})
            capture(p, "landscape")
        print("Browser errors", errors, flush=True)
        assert not errors
        b.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="embedded")
    parser.add_argument("--full", action="store_true")
    parser.add_argument("--full-speed", type=int, choices=(32,64),default=64)
    run(parser.parse_args())
