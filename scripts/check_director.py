"""Exercise continuous playback, manual camera locks and seeking in a real browser."""
import json
import shutil
from urllib.parse import urlparse

from browser import ROOT, frame, sync_playwright


def check():
    files = (ROOT / "dist").resolve()
    assert (files / "index.html").is_file(), "Run npm run build first"
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=shutil.which("chromium"),
            args=["--enable-unsafe-swiftshader", "--disable-dev-shm-usage",
                  "--disable-background-timer-throttling"],
        )
        page = browser.new_page(offline=True, viewport={"width": 1000, "height": 580})
        page.set_default_timeout(240000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console",lambda m: errors.append(m.text[:300]) if m.type=="error" else None)

        def response(route):
            name = urlparse(route.request.url).path.lstrip("/") or "index.html"
            path = (files / name).resolve()
            if path.is_relative_to(files) and path.is_file():
                return route.fulfill(path=path)
            errors.append(name)
            route.abort()

        page.route("http://baku.test/**", response)
        page.goto("http://baku.test/?driver=3&t=1311.6&camera=tv&pip=0&quality=low")
        page.wait_for_selector("#app.ready", state="attached")
        page.wait_for_function("document.documentElement.dataset.carReady==='3'")
        frame(page)
        print("Loaded", flush=True)
        # Sample the public transport controls on animation frames. No simulated
        # time, no private player API and no seeks in this part of the test.
        page.evaluate("""() => {
            const $ = id => document.getElementById(id)
            const rows = window.observed = []
            function read(){
              const t = +$('seek').value
              if (t !== rows.at(-1)?.t) rows.push({t, label:$('cameraName').textContent,
                 lens:$('cameraName').dataset.lens, number:$('number').textContent})
              if(t >= 1346) {
                $('play').click()
                window.done = true
              } else requestAnimationFrame(read)
            }
            read()
            $('play').click()
        }""")
        page.wait_for_function("window.done === true", timeout=270000)
        rows = page.evaluate("window.observed")
        cuts = [r for i,r in enumerate(rows) if not i or r["lens"] != rows[i-1]["lens"]]
        print(json.dumps({"frames":len(rows), "last":rows[-1], "cuts":cuts},ensure_ascii=False),flush=True)
        assert all(r["label"] == "转播" and r["number"] == "3" for r in rows)
        assert [r["lens"] for r in cuts] == ["航拍", "长焦", "无人机", "跟拍"]
        assert all(b["t"] > a["t"] for a,b in zip(rows,rows[1:]))
        for t in (1326.18,1332.68,1344.58):
            k = min(i for i,r in enumerate(rows) if r["t"]>=t+.06)
            assert rows[k]["lens"] in [r["lens"] for r in cuts[1:]]
        # Test both the camera menu and shortcuts at fixed times.
        page.locator("#camera").click()
        assert page.locator("#menu.camera [data-option]").count() == 12
        page.locator('#menu [data-option="drone"]').click()
        frame(page)
        assert page.locator("#cameraName").text_content() == "无人机"
        for key,label,at,lens in [
            ("u","无人机",1365.75,""),("l","长镜头",1322.5,""),
            ("8","航拍",1330.8,""),("7","转播",1330.8,"长焦"),
            ("7","转播",1335.3,"无人机"),("7","转播",1416.51,"长焦"),
            ("7","转播",1417.29,"长焦"),("7","转播",1311.6,"航拍")]:
            page.keyboard.press(key)
            page.evaluate("""t=>{
              const seek=document.querySelector('#seek')
              seek.value=t
              seek.dispatchEvent(new Event('input'))
            }""", at)
            frame(page)
            assert page.locator("#cameraName").text_content()==label
            assert page.locator("#cameraName").get_attribute("data-lens")==lens
            assert abs(float(page.locator("#seek").input_value())-at)<.02
            print(key,at,label,lens,flush=True)
        assert not errors,errors
        browser.close()
        print("PASS",flush=True)


if __name__ == "__main__":
    check()
