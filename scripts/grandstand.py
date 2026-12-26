"""Bake six banks of grandstand silhouettes from the authorised crowd meshes.
Only pose, blend and clothing choices are needed in the Baku wide cameras.
No faces, sponsor marks or imagery from the Vegas grandstand are imported.
"""
from pathlib import Path
import json, struct
import numpy as np
from scipy.spatial.transform import Rotation
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
stream=(root/'scripts/vegas_kit/crowd_people.bin').read_bytes()
assert stream[:4]==b'CRWD'
offset=8+struct.unpack_from('<I',stream,4)[0]
manifest=json.loads(stream[8:offset])
def read(name,width):
    spec=manifest['sections'][name]
    return np.frombuffer(stream,dtype=spec['type'],count=spec['count'],offset=offset+spec['offset']).reshape(-1,width)
frames=read('anim',8).reshape(-1,20,8).astype(float)
r=np.random.default_rng(2704)
def draw_body(draw,x,y,bank):
    body=r.choice(['male','female'],p=[.61,.39])
    name=body+'_near_'
    style=r.choice([0,1,2,3,4,5,6,7,8,9,10,11,12,14,15,17,18,20])
    clip=manifest['clips'][style]
    bones=frames[manifest['rows'][body]+clip['start']+r.integers(clip['frames'])]
    rest=np.array(manifest['rest'][body])
    pos=read(name+'pos',3)+read(name+'heavy',3)*r.random()
    norm=read(name+'nrm',4)[:,:3]/127
    skin=read(name+'skin',4)
    labels=read(name+'id',4)
    parts=[0,int(r.choice([1,2,3,4] if body=='female' else [1,1,1,4]))]
    if r.random()>.52:parts.append(5)
    if style in (3,14,15):parts.append(8)
    if style==8:parts.append(11)
    if style==20:parts.append(10)
    tri=read(name+'tri',3)
    tri=tri[np.isin(labels[tri[:,0],1],parts)]
    p=np.zeros_like(pos);n=np.zeros_like(pos)
    for i in [0,1]:
        ix=skin[:,i].astype(int)
        weight=skin[:,2+i,None]/np.maximum(skin[:,2:].sum(axis=1,keepdims=True),1)
        rotation=Rotation.from_quat(bones[ix,:4])
        p+=weight*(rotation.apply(pos-rest[ix])+bones[ix,4:7])
        n+=weight*rotation.apply(norm)
    yaw=Rotation.from_euler('y',r.uniform(-.42,.45)+.18*np.sin(bank*2))
    p=yaw.apply(p)*r.uniform(.91,1.055)
    n=yaw.apply(n)
    shirt=r.choice(['ecece3','fff5e9','fcfcfc','19385b','283348','245158','556779','23334c','d8dadd',
                    'bc3135','dc2b2d','dd7524','ef8535','312d32','437586','728292','44769c','c5b19b'])
    flesh=r.choice(['d4a483','ac8061','9d7354','e0b38d','f1c59e','c99165'])
    hair=r.choice(['312721','181519','674938','382e28','a76b44'])
    pants=r.choice(['364359','252730','424446','b6ac94','36425c'])
    table=[flesh,shirt,shirt,flesh,pants,pants,'2a2b31',hair,r.choice([shirt,'eff0e9','18304a','c63b2d']),'252731','8eaccb','e1af4d','eeeeee','333441',flesh]
    colors=np.array([tuple(bytes.fromhex(c)) for c in table])
    light=np.clip(.81+.32*n@[-.59,.7,.4],.47,1.19)
    light*=np.clip(.75+p[:,1]*.2,.7,1.1)
    c=np.clip(colors[labels[:,0]]*light[:,None],0,255)[tri].mean(axis=1).astype(int)
    pts=p[tri]
    order=np.argsort(pts[:,:,2].mean(axis=1))
    poly=np.rint(pts[order,:,:2]*[197,-211]+[x,y]).astype(int)
    for coords,color in zip(poly.reshape(-1,6).tolist(),c[order].tolist()):
        draw.polygon(coords,tuple(color))
W,H=4096,512
atlas=Image.new('RGBA',(W,H*6))
for row in range(6):
    im=Image.new('RGBA',(W,H))
    draw=ImageDraw.Draw(im)
    for j in range(36):
        x=int((j+.5)*W/36)
        draw.rounded_rectangle([x-43,382,x+43,500],radius=16,fill='#3d4c5d')
        if r.random()>.955:continue
        draw_body(draw,x,500,row)
    atlas.paste(im,(0,H*row))
atlas.resize((2048,1536),Image.Resampling.LANCZOS).save(root/'public/surfaces/spectators.webp',quality=89,method=5)
