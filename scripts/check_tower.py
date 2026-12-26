"""Smoke-test the V6 timing tower in the static build or the standalone HTML."""
import shutil
import sys
from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import quote
from check_transport import Static
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]


def verify(source: Path):
    single = source.is_file()
    files = source.parent if single else source
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Static, directory=files))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/"
    try:
        verify_url(url + (quote(source.name) if single else ""))
    finally:
        server.shutdown()
        server.server_close()


def verify_url(url: str):
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=shutil.which("chromium"),
            args=["--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
        )
        page = browser.new_page(viewport={"width": 1360, "height": 768})
        page.set_default_timeout(240000)
        page.on("pageerror", lambda error: errors.append(str(error)[:300]))
        page.on("console",lambda m: errors.append(m.text[:250]) if m.type=="error" else None)

        page.on("requestfailed", lambda r: errors.append(r.url[:120]))
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(("http://127.0.0.1:", "blob:", "data:")) else r.abort())
        page.goto(url + "?driver=3&t=4539.75&camera=heli&pip=0&quality=low")
        if errors:
            raise AssertionError(errors)
        print("Loaded", page.title(), flush=True)
        page.wait_for_selector("#app.ready",state="attached")
        page.wait_for_function("document.documentElement.dataset.carReady==='3'")
        page.wait_for_function("document.querySelectorAll('#transport [data-glass-ready]').length===4")
        text = lambda s: page.locator(s).text_content().strip()
        assert text("#lap") == "LAP 39/51", text("#lap")
        assert text("#delta") == "To leader"
        assert page.locator('#tower .row:visible').count() == 22
        assert page.locator('#tower .row .tw-team svg').count() == 22
        assert not page.locator('#tower .tw-column, #tower .gap svg').count()
        assert 'GAINED' not in text('#tower').upper()
        assert text("#cameraName") == "航拍"
        print("22 timing rows, 22 badges, four glass groups and default gap passed", flush=True)
        out = root / "captures"
        out.mkdir(exist_ok=True)
        page.screenshot(path=str(out / "V6.jpg"),type="jpeg",quality=93)
        for label in ("Interval","Tyre age","To leader"):
            page.locator("#delta").evaluate("b=>b.click()")
            page.wait_for_function("v=>document.querySelector('#delta').textContent.trim()===v",arg=label)
        print("Timing column cycle passed",flush=True)
        for t, value in ((4188, "SAFETY CAR"), (5890, "CHEQUERED FLAG"), (4539.75, "RACE")):
            page.evaluate("""t => {
                const seek=document.querySelector('#seek')
                seek.value=t
                seek.dispatchEvent(new Event('input'))
            }""",t)
            page.wait_for_function("v=>document.querySelector('#condition').textContent===v",arg=value)
            print("Tower",t,value,flush=True)
        assert not errors,errors
        browser.close()


if __name__ == "__main__":
    verify(Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root / "dist")
