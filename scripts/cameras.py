"""Camera regression check against the solid street meshes and default zoom."""

import json
import shutil
import subprocess

from browser import ROOT, sync_playwright

dest = ROOT / ".cache" / "cameras.js"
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
assets={name:v for name,v in assets.items() if name in ("data/telemetry.bin","data/race.json","data/track.json","models/boulevard.glb")}
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 1280, "height": 720})
    page.evaluate("assets=>{window.BAKU=assets}", assets)
    page.add_script_tag(path=str(dest))
    report = page.evaluate("Cameras.inspect()")
    print(json.dumps(report))
    for mode, result in report.items():
        assert result["samples"] >= 340
        # Normal very brief overhead gantry occlusion is acceptable in aerial shots.
        assert not result["blocked"] or (
            mode == "heli"
            and result["blocked"] <= 1
            and 4018 <= result["metres"][0] <= 4026
        )
    browser.close()
