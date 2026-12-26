"""Run against the real built player or the self-contained offline document."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import sys
from playwright.sync_api import sync_playwright
from browser import open_page, frame, seek, OUT, ROOT, RACE


class Static(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def run():
    http = ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Static, directory=str(ROOT / "dist"))
    )
    Thread(target=http.serve_forever, daemon=True).start()
    with sync_playwright() as play:
        addr = f"http://127.0.0.1:{http.server_port}/?quality=low"
        embedded = "--offline" in sys.argv
        deep = "--deep" in sys.argv
        if deep:
            addr += "&driver=3&vs=12&camera=tcam&t=5280&panel=compare"
        b, p, errors = open_page(play, "embedded" if embedded else addr, 1440, 900)
        p.set_default_timeout(150000)

        def click(s):
            p.locator(s).first.click()

        def shot(name):
            p.screenshot(
                path=str(OUT / ("timing-" + name + ".jpg")),
                quality=93,
                animations="disabled",
            )
            print("Screenshot", name, "errors", errors, flush=True)

        def body():
            return p.locator("#race-data").inner_text()

        def tab(key):
            click('[data-tab="' + key + '"]')
            assert len(body()) > 40, body()

        def absent(s):
            return not p.locator(s).is_visible()

        def fit():
            assert p.locator("#drawer .list").evaluate(
                "b=>b.scrollWidth<=b.clientWidth+1"
            )

        print("Ready", flush=True)
        if not deep:
            shot("cover")
            click("#explore")
            assert p.locator(".series").count() == 44
            click("#closeDrawer")
            click("#camera")
            click("[data-option=tcam]")
            click('[data-n="3"]')
            seek(p, 5280)
            assert p.locator("#number").inner_text() == "3"
            shot("hud")
            click("#stats")
            assert p.locator("#compareSelect").input_value() != "3"
            p.locator("#compareSelect").select_option("12")
            tab("compare")
        assert "1:45.271" in body() and "1:45.551" in body() and "0.280" in body(), (
            body()[:350]
        )
        assert all(
            x in body()
            for x in ["37.411", "43.154", "24.706", "37.551", "42.992", "25.008"]
        )
        assert "10.676 s" in body() and "+0.523 s" in body() and "+11.199 s" in body()
        assert p.locator(".plot").count() == 6
        fit()
        p.locator("[data-chart=delta]").hover(position={"x": 215, "y": 60})
        assert "km" in p.locator("[data-chart=delta] aside").inner_text()
        shot("compare")
        click("[data-action=prev]")
        assert "锁定第 45 圈" in body()
        click("[data-action=next]")
        click("[data-choice=best]")
        assert "1:44.993" in body() and "1:45.413" in body()
        click("[data-choice=live]")
        click("[data-grid=delta]")
        assert "-0.280" not in body()
        assert "VER 快 0.280 s" in body()
        click("[data-grid=delta]")
        tab("positions")
        assert p.locator("[data-chart=place] .series").count() == 22
        assert p.locator("[data-chart=place] rect[opacity]").count() == 2
        p.locator("[data-chart=place]").hover(position={"x": 521, "y": 30})
        shot("positions")
        click("[data-grid=gap]")
        text = p.locator("[data-figure=gap] tbody tr").nth(46).inner_text()
        assert "+0.523 s" in text and "+11.199 s" in text
        tab("events")
        assert (
            "L49"
            in p.locator("#drawer .moment").filter(has_text="全场最快圈").inner_text()
        )
        shot("moments")
        assert len(p.locator("#drawer [data-event]").all()) >= 28
        for key, count in [
            ("passes", 160),
            ("pits", 36),
            ("control", 125),
            ("radio", 31),
        ]:
            tab(key)
            assert (
                p.locator(
                    "#race-data " + ("tr[data-jump]" if key == "pits" else ".tr-item" if key == "radio" else ".moment")
                ).count()
                == count
            )
            if key == "pits":
                assert "20.802" in body()
        tab("tyres")
        assert p.locator(".stints").count() == 22
        tab("track")
        assert p.locator("[data-map]").count() == 22
        assert "气温" in p.locator("#conditions").inner_text()
        shot("track")
        tab("laps")
        assert p.locator("tr[data-lap]").count() == 51
        assert "1:45.271" in p.locator('[data-lap="46"]').inner_text()
        tab("result")
        assert p.locator("tr.result").count() == 22
        assert all(x in body() for x in ["1:38:02.143", "+0.196", "+10.704"])
        assert "Bortoleto" in p.locator("tr.result").nth(14).inner_text()
        click("[data-choice=road]")
        assert "Bortoleto" in p.locator("tr.result").nth(12).inner_text()
        tab("compare")
        p.locator("#compareSelect").select_option("18")
        assert "未完成本圈" in body()
        click("[data-choice=common]")
        assert "锁定第 7 圈" in body()
        p.locator("#compareSelect").select_option("12")
        click("[data-choice=live]")
        p.locator("[data-chart=delta]").click(position={"x": 320, "y": 60})
        frame(p)
        assert absent("#drawer")
        assert 5250.211 < float(p.locator("#seek").input_value()) < 5355.482
        assert p.locator("#number").inner_text() == "3"
        click("#stats")
        p.locator("#compareSelect").select_option("3")
        assert (
            p.locator("#compareSelect").input_value()
            != p.locator("#focusSelect").input_value()
        )
        tab("compare")
        p.set_viewport_size(dict(width=390, height=844))
        frame(p)
        fit()
        shot("mobile")
        tab("events")
        fit()
        click('#drawer [data-event="0"]')
        frame(p)
        assert absent("#drawer") and float(p.locator("#seek").input_value()) == 0
        seek(p, RACE["duration"])
        assert p.locator("tr.result").count() == 22
        assert "+0.196" in body()
        print("Passed. Browser errors", errors, flush=True)
        assert not errors, errors
        b.close()
    http.shutdown()
    http.server_close()


if __name__ == "__main__":
    run()
