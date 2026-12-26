"""Capture the actual WebGL player frame by frame, independent of GPU throughput."""

import argparse
import base64
import subprocess

from browser import ROOT, open_page, sync_playwright

# Each take is (view, car, first race second, clip seconds, playback multiplier).
takes = [
    ("7", 63, 0, 2.3, 1),
    ("8", 63, 2.3, 1.55, 1),
    ("6", 3, 3.85, 2.3, 1),
    ("9", 3, 12.52, 2.0, 0.75),
    ("1", 81, 25, 1.8, 1),
    ("6", 63, 58.1, 2.6, 0.92),
    ("8", 63, 61, 1.9, 0.87),
    ("9", 63, 3388.9, 2.25, 1),
    ("7", 3, 4183, 2.15, 1.35),
    ("3", 3, 5879.0, 2.5, 1),
    ("7", 63, 5881.4, 2.55, 0.4),
]
fps = 20
parser = argparse.ArgumentParser()
parser.add_argument("--stills", action="store_true")
parser.add_argument("--video", action="store_true")
parser.add_argument(
    "--mix", action="store_true", help="Remix the cached frames without capturing again"
)
parser.add_argument("--study",action="store_true",help="Short reel for the Baku scenery revision")
args = parser.parse_args()
if args.study:
    takes = [("9",3,12.68,1.75,0.42),("1",3,10.92,1.5,0.86),("7",63,59.49,1.5,0.32),("4",63,60.24,2,0.67),("8",63,61.05,1.5,0.68),("7",63,5881.64,1.25,0.48)]
    fps=16
stills = [
    ("Cover", None, 63, 0),
    ("Start", "7", 63, 1.4),
    ("Boulevard", "8", 63, 1.4),
    ("Chase", "6", 3, 2.6),
    ("Racing", "9", 3, 13.4),
    ("Onboard", "3", 3, 5881.64),
    ("Cockpit", "1", 3, 5881.15),
    ("Castle", "6", 63, 59.3),
    ("OldCity", "8", 63, 61.2),
    ("Service", "9", 63, 3389.7),
    ("Pit", "7", 3, 4183.2),
    ("Finish", "7", 63, 5882.143),
    ("Final", "7", 63, 5923.543),
]
with sync_playwright() as play:
    b, p, errors = open_page(play, "embedded", 1024 if args.study else 1280, 576 if args.study else 720)
    p.add_style_tag(
        content="*, *::before, *::after {transition:none!important;animation:none!important}"
    )

    def frame(t):
        p.locator("#seek").evaluate(
            """(el,t)=>{
          el.value=t
          el.dispatchEvent(new Event('input'))
          return new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))
        }""",
            t,
        )

    def shot(file=None):
        return p.screenshot(
            path=str(file) if file else None, type="jpeg", quality=93, timeout=60000
        )

    def focus(camera, driver):
        p.locator('[data-n="' + str(driver) + '"]').evaluate("el=>el.click()")
        p.keyboard.press(camera)
        p.wait_for_function("n=>!('carReady' in document.documentElement.dataset)||document.documentElement.dataset.carReady===String(n)", arg=driver, timeout=60000)

    if args.stills:
        shot(ROOT / "media" / "Cover.jpg")
    # An audio-only remix renders the bank offline. Do not start the live
    # player and a second full-rate sound field in the capture browser.
    if args.video or args.stills:
        p.locator("#enter").click(timeout=90000)
        p.keyboard.press("Space")
        p.keyboard.press("m")
    if args.stills:
        for name, camera, n, t in stills[1:]:
            focus(camera, n)
            frame(t)
            shot(ROOT / "media" / (name + ".jpg"))
            print("Still", name, flush=True)
        frame(0)
    if args.video:
        if args.study:
            p.keyboard.press('h')
        dest = ROOT / ".cache" / "preview-video.mp4"
        dest.parent.mkdir(exist_ok=True)
        proc = subprocess.Popen(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-f",
                "image2pipe",
                "-framerate",
                str(fps),
                "-c:v",
                "mjpeg",
                "-i",
                "-",
                "-an",
                "-vcodec",
                "libx264",
                "-threads",
                "2",
                "-preset",
                "fast",
                "-crf",
                "22",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(dest),
            ],
            stdin=subprocess.PIPE,
        )
        for camera, n, start, length, speed in takes:
            focus(camera, n)
            for i in range(round(length * fps)):
                frame(start + i * speed / fps)
                proc.stdin.write(shot())
            print("Take", camera, n, start, length, flush=True)
        proc.stdin.close()
        assert proc.wait() == 0
        print(dest, flush=True)
    if args.mix or args.video:
        folder = ROOT / ".cache"
        audio_bundle = folder / "mix.js"
        subprocess.run(
            [
                "npx",
                "--no-install",
                "esbuild",
                "scripts/mix.ts",
                "--bundle",
                "--minify",
                "--global-name=PreviewMix",
                "--outfile=" + str(audio_bundle),
            ],
            check=True,
            cwd=ROOT,
        )
        p.add_script_tag(path=str(audio_bundle))
        raw = p.evaluate(
            "([takes, fps]) => PreviewMix.render(takes, fps)", [takes, fps]
        )
        pcm = base64.b64decode(raw)
        assert len(pcm) == sum(round(t[3] * fps) for t in takes) * 48000 // fps * 4
        assert any(pcm)
        path = ROOT / "media" / "Baku-26-preview.mp4"
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-i",
                str(folder / "preview-video.mp4"),
                "-f",
                "s16le",
                "-ar",
                "48000",
                "-ac",
                "2",
                "-i",
                "-",
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-b:a",
                "160k",
                "-movflags",
                "+faststart",
                str(path),
            ],
            input=pcm,
            check=True,
        )
        print(path, flush=True)
    b.close()
    assert not errors, errors
