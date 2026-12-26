"""Exercise all focused LOD0 cars in the built player and save visual QA sheets."""

import json
import shutil
import struct
import subprocess
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
OUT = ROOT / "proof" / "drivers"


class Static(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass  # The request and response listeners collect failures.


def sheet(paths, name):
    if not paths:
        return
    subprocess.run(
        [
            "montage",
            *map(str, paths),
            "-background",
            "#101421",
            "-tile",
            "3x",
            "-geometry",
            "416x234+3+3",
            "-quality",
            "91",
            str(OUT / (name + ".jpg")),
        ],
        check=True,
    )


def expected(data, d, index):
    """Compare HUD against exact packed telemetry samples, not cached driver labels."""
    start, count = d["offset"], d["size"]
    speed = struct.unpack_from("<H", data, start + count * 6 + index * 2)[0]
    rpm = struct.unpack_from("<H", data, start + count * 8 + index * 2)[0]
    gear, gas, brake = (data[start + count * i + index] for i in (10, 11, 12))
    return [str(speed), str(gear or "N"), f"{rpm:,} RPM", f"{gas}%", f"{brake}%"]


def check(play, url):
    race = json.loads((DIST / "data/race.json").read_text())
    data = (DIST / "data/telemetry.bin").read_bytes()
    drivers = race["drivers"]
    assert len(drivers) == len({d["n"] for d in drivers}) == 22
    browser = play.chromium.launch(
        executable_path=shutil.which("chromium"),
        args=["--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
    )
    page = browser.new_page(viewport={"width": 1152, "height": 648})
    errors, samples = [], []
    grid, cameras = [], []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on("requestfailed", lambda req: errors.append(f"{req.failure} {req.url}"))
    page.on("response", lambda res: errors.append(f"{res.status} {res.url}") if res.status >= 400 else None)

    def inspect(d, time, mode, name, collection):
        number = str(d["n"])
        page.wait_for_function(
            "selectedNumber => document.documentElement.dataset.carReady === selectedNumber",
            arg=number,
            timeout=45000,
        )
        page.wait_for_function(
            """([number, mode, time]) =>
                document.querySelector('#number').textContent === number &&
                document.querySelector('#cameraName').textContent === mode &&
                document.querySelector('#seek').valueAsNumber === time""",
            arg=[number, mode, time],
            timeout=12000,
        )
        page.evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))")
        reading = page.evaluate("""() => [
            ...['speed','gear','rpm'].map(id => document.getElementById(id).textContent),
            ...['gas','brake'].map(id => document.getElementById(id).style.width)
        ]""")
        target = expected(data, d, round(time * race["hz"]))
        path = OUT / (name + ".jpg")
        page.screenshot(path=str(path), quality=92, animations="disabled", timeout=45000)
        collection.append(path)
        record = dict(code=d["code"], number=number, time=time, mode=mode, telemetry=reading, file=path.name)
        samples.append(record)
        print(record, flush=True)
        assert reading == target, (name, reading, target)

    def follow(d):
        page.locator(f'#ranking .row[data-n="{d["n"]}"]').evaluate("el => el.click()")

    try:
        page.goto(url + "?t=2&driver=63&camera=orbit", timeout=90000)
        page.wait_for_function("document.querySelector('#app.ready')", timeout=90000)
        page.add_style_tag(content="*,*::before,*::after{animation:none!important;transition:none!important}")
        assert page.locator("#ranking .row").count() == 22
        for i, d in enumerate(drivers, 1):
            follow(d)
            inspect(d, 2, "环绕", f"{i:02}-{d['code']}-{d['n']}", grid)
        ver = next(d for d in drivers if d["n"] == 3)
        follow(ver)
        page.locator("#seek").evaluate(
            """el => { el.value = '13'; el.dispatchEvent(new Event('input')) }"""
        )
        for key, mode in [
            ("1", "驾驶舱"), ("2", "头盔视角"), ("3", "车载"),
            ("4", "车鼻"), ("5", "后视"), ("6", "尾随"),
            ("7", "转播"), ("8", "航拍"), ("9", "环绕"),
        ]:
            page.keyboard.press(key)
            inspect(ver, 13, mode, f"camera-{key}-VER", cameras)
        assert not errors, errors
    finally:
        browser.close()
        (OUT / "report.json").write_text(
            json.dumps(dict(samples=samples, errors=errors), ensure_ascii=False, indent=2)
        )
        sheet(grid[:12], "drivers-01-12")
        sheet(grid[12:], "drivers-13-22")
        sheet(cameras, "cameras")
        print(f"{len(grid)} cars, {len(cameras)} cameras, browser errors {errors}", flush=True)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Static, directory=str(DIST))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as play:
                check(play, f"http://127.0.0.1:{server.server_port}/")
        finally:
            server.shutdown()
