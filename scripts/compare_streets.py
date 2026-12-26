"""Refresh the owner's existing split view with V6/V7 Chromium frames.
Prior thumbnails and old hashes remain available. Run before npm run build.
"""
from pathlib import Path
import shutil
from PIL import Image
from check_streets import CASES

root=Path(__file__).resolve().parents[1]
out=root/'public/compare'
html=root/'public/compare.html'
entries=[
    ('approach','旧城入口','石拱廊、窗檐与铁艺阳台'),
    ('turn15','15 号弯','遮阳篷、窗台与制动痕迹'),
    ('castle','城堡爬坡','石墙、波形护栏与街边商铺'),
    ('azadliq','2 号弯后','沿街立面与长直道'),
    ('old-town','旧城看台','窄街护网与沿街建筑'),
    ('pit','发车直道','维修区、看台与赛道标识'),
    ('waterfront','海滨大道','沿街商铺、围网与护栏'),
    ('city','巴库全景','屋顶、街区与里海水面'),
]
body=html.read_text()
def inject(src,area,replacement):
    start='<!-- '+area+' -->'
    end='<!-- /'+area+' -->'
    i=src.index(start)+len(start)
    j=src.index(end,i)
    return src[:i]+'\n'+replacement+src[j:]
times={k:(t,mode) for k,t,mode in CASES}
shots=[]
buttons=[]
for i,(key,label,note) in enumerate(entries):
    tag='v7-'+key if key in ('azadliq','old-town','city') else key
    t,mode=times[key]
    cam,cam_name={6:('chase','跟拍'),3:('tcam','车载'),0:('map','全景')}[mode]
    for folder,v in [('before',6),('after',7)]:
        src=root/'captures'/folder/(key+'.jpg')
        with Image.open(src) as frame:
            assert frame.size==(1280,660)
        shutil.copyfile(src,out/f'{key}-v{v}.jpg')
    hidden=' hidden' if i else ''
    desc=f'{label} · {cam_name}'
    shots.append(f'''      <div class="shot" id="shot-{tag}" data-id="{tag}" data-street="2" data-link="./?driver=3&amp;t={t}&amp;camera={cam}&amp;pip=0"
          data-time="00:{int(t//60):02d}:{t%60:06.3f}" data-description="{desc}" data-note="{note}"{hidden}>
        <img src="./compare/{key}-v7.jpg" width="1280" height="660" alt="V7 {desc}，{note}">
        <img class="previous" src="./compare/{key}-v6.jpg" width="1280" height="660" alt="V6 {desc}">
      </div>''')
    buttons.append(f'''      <button type="button" data-id="{tag}" aria-controls="shot-{tag}" aria-pressed="{'false' if i else 'true'}">
        <img src="./compare/{key}-v7.jpg" width="112" height="58" alt="">
        <span>{label}<small>{cam_name}</small></span>
      </button>''')
body=inject(body,'views','\n'.join(shots)+'\n')
body=inject(body,'choices','\n'.join(buttons)+'\n')
html.write_text(body)
print('Updated',len(entries),'matched views')
