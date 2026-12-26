"""Run against an existing build with python3 scripts/check_audio.py."""

import sys
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from browser import RACE, open_page, sync_playwright
from check_all import DIST, Static


# Installed before the first playback gesture. Observe the real worklet and tap
# each channel after the limiter, without putting a probe in the audible path.
PROBE = """() => {
  const q = window.qa = {reports: 0, stats: {}, ear: {}, errors: [], taps: []}
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function(to, ...args) {
    if (to === this.context.destination) {
      const split = this.context.createChannelSplitter(2)
      connect.call(this, split)
      for (let ch = 0; ch < 2; ch++) {
        const meter = this.context.createAnalyser()
        meter.fftSize = 4096
        connect.call(split, meter, ch)
        q.taps.push(meter)
      }
    }
    return connect.call(this, to, ...args)
  }
  const buffer = new Float32Array(4096)
  q.peaks = () => q.taps.map(meter => {
    if (meter.context.state !== 'running') return 0
    meter.getFloatTimeDomainData(buffer)
    let peak = 0
    for (const v of buffer) peak = Math.max(peak, Math.abs(v))
    if (!Number.isFinite(peak)) throw Error('Nonfinite audio at destination')
    return peak
  })
  window.AudioWorkletNode = class extends AudioWorkletNode {
    constructor(...args) {
      super(...args)
      this.addEventListener('processorerror', () => q.errors.push('processorerror'))
      const port = this.port, send = port.postMessage.bind(port)
      port.postMessage = (m, ...rest) => {
        if (m.kind === 'ear') q.ear = {...m.ear}
        return send(m, ...rest)
      }
      port.addEventListener('message', ({data}) => {
        if (data?.peak === undefined) return
        q.reports++
        q.stats = data
        if (!['t','level','peak','ears','agc','jumps'].every(k => Number.isFinite(data[k])))
          q.errors.push('Nonfinite or missing processor statistics')
      })
      port.start()
    }
  }
  q.read = () => ({...q.stats, reports:q.reports, ear:q.ear.id, peaks:q.peaks(),
    state:q.taps[0]?.context.state, time:document.querySelector('#seek').valueAsNumber,
    errors:q.errors})
}"""


def check(page, errors):
    if "--audio-only" in sys.argv:
        # Software rasterization can take seconds per frame on CI. Keep the
        # director, camera matrices and full audio graph. Skip only GPU draws
        # after the first rendered frame in this optional control-path check.
        page.evaluate("""() => {
          const proto = WebGL2RenderingContext.prototype
          for (const key of ['drawElements','drawArrays','drawArraysInstanced','drawElementsInstanced'])
            proto[key] = () => {}
        }""")
    page.evaluate(PROBE)
    key = page.keyboard.press
    click = page.click
    read = lambda: page.evaluate("qa.read()")

    def wait(test, timeout=30000):
        page.wait_for_function("() => " + test, polling=80, timeout=timeout)

    def audible(label, timeout=30000):
        # Require fresh output after each change, not a buffered pre-cut sample.
        start = read()["reports"]
        wait(
            f"qa.reports >= {start + 3} && qa.stats.ears >= 1 && qa.stats.peak > 0"
            " && qa.peaks().length >= 2 && qa.peaks().slice(0,2).every(v => v > 0.0001)",
            timeout,
        )
        snapshot = read()
        print(label, snapshot, flush=True)
        assert not snapshot["errors"], snapshot
        return snapshot

    def silent(label):
        wait("qa.taps.length >= 2 && qa.peaks().every(v => v < 0.00001)")
        # Keep sampling past the fade and any delayed reflections.
        for _ in range(3):
            page.wait_for_timeout(120)
            snapshot = read()
            assert max(snapshot["peaks"]) < 0.00001, (label, snapshot)
        print(label, snapshot, flush=True)

    try:
        key("Space")
        first = audible("Broadcast", 90000)
        assert first["time"] > 59 and page.inner_text("#number") == "63"
        wait("qa.ear.car === -1")
        key("m")
        wait("document.querySelector('#mute').getAttribute('aria-pressed') === 'true'")
        silent("M muted")
        key("m")
        audible("M restored")
        key("Space")
        silent("Paused")
        paused = read()["time"]
        key("m")
        key("m")
        silent("Unmuting while paused")
        assert read()["time"] == paused
        key("Space")
        key("3")
        wait("qa.ear.inside && qa.ear.car === 0")
        assert page.inner_text("#cameraName") == "车载"
        audible("Onboard RUS")
        page.locator('#ranking [data-n="3"]').evaluate("el => el.click()")
        target = next(i for i, d in enumerate(RACE["drivers"]) if d["n"] == 3)
        wait(f"qa.ear.inside && qa.ear.car === {target}")
        assert page.inner_text("#number") == "3"
        audible("Onboard VER")

        click("#settings")
        defaults = page.evaluate("() => ['vol','motor','wind','rivals'].map(k => document.getElementById(k).value)")
        for name, value in (("motor", 118), ("wind", 48), ("rivals", 67), ("vol", 0)):
            page.locator("#" + name).fill(str(value))
            assert page.inner_text(f"#{name}Value") == f"{value}%"
        silent("Master at zero")
        old = page.get_attribute("#crowd", "aria-pressed")
        click("#crowd")
        assert page.get_attribute("#crowd", "aria-pressed") != old
        click("#resetMix")
        assert [page.input_value("#" + s) for s in ("vol", "motor", "wind", "rivals")] == defaults
        assert page.get_attribute("#crowd", "aria-pressed") == old
        key("Escape")
        before = audible("Mix restored")

        # Drag the range control with real pointer events, including a pause
        # while holding the thumb. Use its lower edge to avoid event markers.
        box = page.locator("#seek").bounding_box()
        x, y = box["x"], box["y"] + box["height"] - 3
        page.mouse.move(x + box["width"] * 0.22, y)
        page.mouse.down()
        page.mouse.move(x + box["width"] * 0.50, y, steps=3)
        silent("Scrubbing")
        page.mouse.up()
        wait(f"qa.stats.jumps > {before['jumps']} && qa.stats.t > 2800 && qa.stats.t < 3200")
        audible("Seek resumed")
        key("7")
        wait(f"qa.ear.car === -1 && qa.ear.focus === {target}")
        audible("Trackside VER")
        for _ in range(3):
            key("=")
        wait("document.querySelector('#rate').textContent === '8×'")
        silent("8x")
        for _ in range(3):
            key("-")
        audible("1x restored")
        key("m")
        silent("Final mute")
        assert not errors and not read()["errors"], (errors, read())
    except Exception:
        print("Audio check failed", read(), errors, flush=True)
        raise


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Static, directory=str(DIST))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as play:
                url = f"http://127.0.0.1:{server.server_port}/?driver=63&t=59&camera=tv&quality=low"
                browser, page, errors = open_page(play, url, 1024, 600)
                try:
                    check(page, errors)
                finally:
                    browser.close()
        finally:
            server.shutdown()
