"""Check the Baku replay's bottom actions with Playwright and Chromium.

Pass a local dist folder or an exported Baku HTML file. The test serves
only that build on a temporary loopback port.
"""

import shutil
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import quote

from playwright.sync_api import sync_playwright


class Static(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check_replay(source, screenshots):
    html = source.is_file()
    folder = source.parent if html else source
    screenshots.mkdir(exist_ok=True, parents=True)
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Static, directory=folder))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/"
    url = (
        base + (quote(source.name) if html else "") + "?driver=3&camera=chase&t=4539.75&quality=low"
    )
    try:
        with sync_playwright() as play:
            browser = play.chromium.launch(
                executable_path=shutil.which("chromium"),
                args=["--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
            )
            page = browser.new_page(viewport={"width": 1600, "height": 915})
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)[:300]))
            page.on(
                "console",
                lambda msg: errors.append(msg.text[:300]) if msg.type == "error" else None,
            )
            page.on(
                "request",
                lambda req: (
                    errors.append(req.url[:110])
                    if req.url.startswith("http")
                    and not (req.url == url if html else req.url.startswith(base))
                    else None
                ),
            )
            page.set_default_timeout(150000)
            el = page.locator

            def rest(ms=160):
                page.wait_for_timeout(ms)
                page.evaluate(
                    "new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))"
                )

            def shot(name):
                r = el("#transport").bounding_box()
                page.screenshot(
                    path=str(screenshots / (name + ".png")),
                    clip={
                        "x": 0,
                        "y": r["y"] - 15,
                        "width": page.viewport_size["width"],
                        "height": page.viewport_size["height"] - r["y"] + 15,
                    },
                )

            def click(q):
                el(q).first.click()
                rest()

            def key(k):
                page.keyboard.press(k)
                rest()

            def park():
                page.mouse.move(180, 200)
                rest(500)

            def bounds():
                return page.evaluate("""() => {
                  const box = s => document.querySelector(s).getBoundingClientRect()
                  const shell=box('#transport'), track=box('.replay-timeline')
                  const visible=[...document.querySelectorAll('.replay-controls button')].filter(b=>b.offsetWidth)
                  const failures=visible.filter(b=>{
                    const r=b.getBoundingClientRect()
                    return r.left<0 || r.right>innerWidth || r.top<shell.top-1 || r.bottom>innerHeight ||
                      (b.id!=='rate' && !b.querySelector('svg')?.getBoundingClientRect().width)
                  }).map(b=>b.id)
                  if(track.left<0||track.right>innerWidth+0.5 || track.height<45)failures.push('track')
                  if(box('#scrub').width<110)failures.push('scrub')
                  if(visible.some(b=>{const r=b.getBoundingClientRect(); return r.left+1<track.right&&r.right-1>track.left&&r.top+1<track.bottom&&r.bottom-1>track.top}))failures.push("overlap")
                  return failures
                }""")

            try:
                page.goto(url, timeout=180000)
                page.wait_for_selector("#app.ready", state="attached", timeout=180000)
                if html:
                    page.context.set_offline(True)
                page.wait_for_function(
                    "document.querySelectorAll('#transport [data-glass-ready]').length===4"
                )
                rest(450)
                assert el("#transport [role=toolbar]").count() == 2
                assert el("#transport [role=separator]").count() == 2
                assert el('#transport button[tabindex="0"]:not(.moment)').count() == 2
                assert el("#lap").inner_text().startswith("LAP 39")
                assert el("#delta").inner_text() == "To leader"
                assert el("#momentMarks button").count() >= 6
                assert not bounds(), bounds()
                shot("bar")
                print(
                    "Four active glass lenses, two toolbars, event markers and English standings passed"
                )
                original = el("#seek").input_value()
                el("#mute").focus()
                key("ArrowRight")
                assert page.evaluate("document.activeElement.id") == "camera", page.evaluate(
                    "document.activeElement.id"
                )
                key("End")
                assert page.evaluate("document.activeElement.id") == "hide"
                key("Home")
                assert page.evaluate("document.activeElement.id") == "mute"
                assert el("#seek").input_value() == original
                key("ArrowRight")
                key("Space")
                assert el("#menu.camera").is_visible()
                assert el("#play").get_attribute("aria-label") == "播放"
                assert el("#menu [data-option]").count() == 12
                print("Roving focus, Home/End and keyboard activation without seeking passed")
                click('[data-option="drone"]')
                assert el("#cameraName").text_content() == "无人机"
                key("l")
                assert el("#cameraName").text_content() == "长镜头"
                key("6")
                before = el("#settings").bounding_box()["width"]
                el("#settings").hover()
                rest(540)
                assert el("#settings").bounding_box()["width"] > before + 25
                shot("hover")
                click("#settings")
                assert el("#menu.settings").is_visible()
                key("Escape")
                park()
                click("#stats")
                assert el("#drawer nav [data-tab]").count() == 7
                click("#drawer nav [data-tab=compare]")
                assert el("#drawer [data-tab=compare]").get_attribute("aria-selected") == "true"
                click("#closeDrawer")
                click("#info")
                assert el("#drawer").is_visible()
                key("Escape")
                click("#hide")
                assert el("#restore").is_visible()
                click("#restore")
                park()
                print(
                    "Camera switching, label reveal, settings, data, help, hide and restore passed"
                )
                old = el("#mute").get_attribute("aria-pressed")
                click("#mute")
                assert el("#mute").get_attribute("aria-pressed") != old
                click("#rate")
                click('[data-option="2"]')
                assert el("#rate").inner_text() == "2×"
                click("#play")
                assert el("#play").get_attribute("aria-label") == "暂停"
                click("#play")
                assert el("#play").get_attribute("aria-label") == "播放"
                assert float(el("#seek").input_value()) > float(original)
                click("#back")
                new = el("#seek").input_value()
                click("#next")
                assert float(el("#seek").input_value()) > float(new)
                park()
                r = el("#seek").bounding_box()
                page.mouse.click(r["x"] + r["width"] * 0.27, r["y"] + 0.68 * r["height"])
                rest()
                assert (
                    abs(
                        float(el("#seek").input_value()) / float(el("#seek").get_attribute("max"))
                        - 0.27
                    )
                    < 0.008
                )
                park()
                print("Mute, speed, play/pause, previous/next and seeking passed")
                for w, h in [
                    (1366, 768),
                    (1024, 670),
                    (960, 600),
                    (760, 650),
                    (640, 768),
                    (484, 810),
                    (390, 844),
                    (360, 720),
                    (320, 640),
                ]:
                    page.set_viewport_size({"width": w, "height": h})
                    rest(290)
                    result = bounds()
                    print("Layout", w, h, result or "passed")
                    if result or w in (390, 760, 1024):
                        shot(f"bar-{w}")
                    assert not result, result
                page.set_viewport_size({"width": 390, "height": 844})
                rest(400)
                click("#stats")
                assert el("#drawer").is_visible()
                click("#closeDrawer")
                click("#camera")
                assert el("#menu.camera").is_visible()
                key("Escape")
                assert not errors, errors
                print("Phone controls passed. No browser errors.")
            except Exception:
                print(errors, el("body").inner_text()[:600])
                page.screenshot(path=str(screenshots / "failure.png"), animations="disabled")
                raise
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    check_replay(
        Path(sys.argv[1]).resolve(),
        Path(sys.argv[2]) if len(sys.argv) > 2 else Path("captures/transport"),
    )
