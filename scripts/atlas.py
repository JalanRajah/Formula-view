"""Produce packed Blender material sources from the renderer's own canvas atlas."""
from pathlib import Path
import base64, io, shutil, subprocess
from playwright.sync_api import sync_playwright
from PIL import Image

root=Path(__file__).resolve().parents[1]
output=root/'.cache/baku-skins'
output.mkdir(parents=True,exist_ok=True)
source=(root/'src/district.ts').read_text()+'\nwindow.bakuWalls=facades().map.image.toDataURL()'
js=subprocess.check_output([str(root/'node_modules/.bin/esbuild'),'--loader=ts','--bundle','--format=iife'],input=source,text=True,cwd=root/'src')
with sync_playwright() as playwright:
    browser=playwright.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(offline=True)
    page.add_script_tag(content=js)
    content=base64.b64decode(page.evaluate('window.bakuWalls').split(',')[1])
    browser.close()
sheet=Image.open(io.BytesIO(content))
for k in range(8):
    x,y=k%4*512,k//4*1024
    sheet.crop((x,y,x+512,y+1024)).save(output/('wall%d.png'%k))
