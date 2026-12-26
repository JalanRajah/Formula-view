"""Camera regression check against the solid street meshes and default zoom."""

import json
import shutil
import subprocess

from browser import ROOT, sync_playwright

dest = ROOT / ".cache" / "cameras.js"
dest.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(
    [
        "npx",
        "--no-install",
        "esbuild",
        "scripts/cameras.ts",
        "--bundle",
        "--global-name=Cameras",
        "--outfile=" + str(dest),
    ],
    check=True,
    cwd=ROOT,
)
assets = json.loads(
    (ROOT / "media/Baku-26.html")
    .read_text()
    .split("<script>window.BAKU=", 1)[1]
    .split("</script>", 1)[0]
)
assets={name:v for name,v in assets.items() if name in ("data/telemetry.bin","data/race.json","data/track.json","models/boulevard.glb","data/streets.json","models/fronts.glb","data/fronts.json","data/fence.json","surfaces/district.jpg","surfaces/spectators.webp","models/service.glb")}
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 1280, "height": 720})
    page.evaluate("assets=>{window.BAKU=assets}", assets)
    page.add_script_tag(path=str(dest))
    report = page.evaluate("Cameras.inspect()")
    print(json.dumps(report))
    for mode, result in report.items():
        assert result["samples"] >= 340
        # Ray hits are kept in the report. A car directly under a sign can
        # be hidden from above, but the view on either side must be clear.
        for issue in result["issues"]:
            bridges = (106,608,1270,1850,2520,3050,3540,4020,4644,5250,5795)
            gantry = (min(abs(issue["s"]-m) for m in bridges)<6
                      and 4.8 <= issue["height"] <= 8.2)
            # The lamp heads are at 8.71–8.88 m (see city.ts).
            lamp = 8.6 <= issue["height"] <= 8.97 and issue["hiddenMs"] <= 30
            assert (issue["lens"] == "heli"
                    and issue["hiddenMs"] <= 125
                    and (gantry or lamp)), issue
    browser.close()
