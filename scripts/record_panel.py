"""Frame-accurate capture, pixel data comes from the built player."""

import subprocess, math
from check_panel import Static, ThreadingHTTPServer, Thread, partial
from browser import ROOT, open_page, sync_playwright

srv = ThreadingHTTPServer(
    ("127.0.0.1", 0), partial(Static, directory=str(ROOT / "dist"))
)
Thread(target=srv.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{srv.server_port}/?driver=3&vs=12&t=5280&camera=tcam&panel=compare&quality=low"
export = ROOT / "media" / "Baku-26-timing.mp4"
export.parent.mkdir(exist_ok=True)
with sync_playwright() as play:
    b, p, err = open_page(play, url, 1440, 900)
    p.set_default_timeout(160000)
    p.wait_for_timeout(1300)
    p.screenshot(timeout=150000)
    print("Capturing built player", flush=True)
    output = subprocess.Popen(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-f",
            "image2pipe",
            "-framerate",
            "24",
            "-c:v",
            "mjpeg",
            "-i",
            "pipe:0",
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-threads",
            "3",
            "-crf",
            "16",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            str(export),
        ],
        stdin=subprocess.PIPE,
    )

    def grab(n=1):
        image = p.screenshot(type="jpeg", quality=94)
        for _ in range(n):
            output.stdin.write(image)

    def sweep(name, count=38):
        box = p.locator("[data-chart=" + name + "]").bounding_box()
        for i in range(count + 1):
            f = (1 - math.cos(math.pi * i / count)) / 2
            p.mouse.move(
                box["x"] + box["width"] * (0.1 + f * 0.854),
                box["y"] + box["height"] * 0.53,
            )
            grab()
        grab(12)

    def scroll(d, n=24):
        p.mouse.move(650, 640)
        el = p.locator("#race-data")
        y = el.evaluate("el=>el.scrollTop")
        for i in range(n):
            el.evaluate(
                "(el,v)=>el.scrollTop=v",
                y + d * (1 - math.cos(math.pi * i / (n - 1))) / 2,
            )
            grab()

    def tab(name):
        p.locator('button[data-tab="' + name + '"]').first.click()
        p.mouse.move(592, 411)
        p.wait_for_timeout(150)
        print("Recording", name, flush=True)

    grab(34)
    sweep("delta", 49)
    scroll(460)
    sweep("speed", 42)
    tab("positions")
    grab(20)
    box = p.locator("[data-chart=place]").bounding_box()
    for j in range(44):
        x = box["x"] + box["width"] * (47 + (9 + 37 * j / 43) * 525 / 51) / 624
        p.mouse.move(x, box["y"] + box["height"] * 0.088)
        grab()
    grab(25)
    tab("events")
    grab(22)
    scroll(210, 21)
    grab(20)
    tab("tyres")
    grab(34)
    tab("track")
    grab(36)
    tab("result")
    grab(48)
    assert not err, err
    output.stdin.close()
    assert output.wait() == 0
    b.close()
    print(export, export.stat().st_size, "bytes")
srv.shutdown()
