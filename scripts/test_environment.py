"""Offline geometry, placement, surface and fence tests for the shipped files."""
import gzip, json, struct
from pathlib import Path

import numpy as np
import shapely as sh

base = Path(__file__).resolve().parents[1] / 'public'
data = base/'data'
layout = json.loads((data/'fronts.json').read_text())
track = np.array(json.loads((data/'track.json').read_text()))
buf = (base/'models/fronts.glb').read_bytes()
magic, version, size, count, kind = struct.unpack_from('<4sIII4s', buf)
assert (magic, version, size, kind) == (b'glTF', 2, len(buf), b'JSON')
gltf = json.loads(buf[20:20+count])
items = {n['name']: n['mesh'] for n in gltf['nodes'] if 'mesh' in n}
assert set(layout) == set(items)
bounds = []
for name, places in layout.items():
    assert len(places)
    geo = gltf['meshes'][items[name]]['primitives'][0]['attributes']
    assert {'POSITION','NORMAL','COLOR_0'} <= set(geo)
    acc = gltf['accessors'][geo['POSITION']]
    # glTF's local X is along the wall, +Z faces the sidewalk. Recover
    # every rotated plan envelope from the actual exported vertex extrema.
    x0,_,z0 = acc['min']
    x1,_,z1 = acc['max']
    x, north, h, yaw, sx, sy, sz, tone = np.array(places).T
    assert np.isfinite(places).all()
    assert min(sx.min(), sy.min(), sz.min())>0 and tone.min()>=0 and tone.max()<6
    X = sx[:,None]*np.array([x0,x1,x1,x0])
    Z = sz[:,None]*np.array([z0,z0,z1,z1])
    a,b = np.cos(yaw)[:,None],np.sin(yaw)[:,None]
    boxes = np.stack((x[:,None]+a*X+b*Z, north[:,None]+b*X-a*Z),axis=-1)
    bounds.extend(sh.polygons(boxes))
shapes = np.array(bounds)
tree = sh.STRtree(shapes)
pts = sh.points(track[:,:2])
reserve = sh.distance(pts, shapes[tree.nearest(pts)]) - track[:,3]
print('Models', len(items), 'placements', len(shapes), 'minimum clearance at 1m stations', round(float(reserve.min()),3),'metres at',reserve.argmin())
assert reserve.min()>.50
# Check the wider pit region independently of the nominal course width.
idx = np.arange(len(track))
width = np.where(idx<380,18.,np.where(idx<530,18-(idx-380)*11/150,np.where(idx>5750,np.minimum(18,7.8+(idx-5750)*.083),track[:,3])))
t = np.roll(track[:,:2],-1,axis=0)-np.roll(track[:,:2],1,axis=0)
left = t[:,::-1]*[-1,1]/np.linalg.norm(t,axis=1)[:,None]
leftEdge = track[:,:2]+left*np.maximum(track[:,3],width)[:,None]
rightEdge = track[:,:2]-left*track[:,3,None]
lane = sh.polygons(np.stack([leftEdge,rightEdge,np.roll(rightEdge,-1,axis=0),np.roll(leftEdge,-1,axis=0)],axis=1))
hits = tree.query(lane,predicate='intersects')
assert hits.shape[1]==0, hits[:,:5]
print('No new envelope intersects any of',len(lane),'surface quads including pit lane')
fence = json.loads((data/'fence.json').read_text())
windows=[]
for key, spans in fence['bays'].items():
    edge, start = map(int, key.split(':'))
    stop = 0
    for a,b,lo,hi,sag,tint in spans:
        assert abs(a-stop)<.001 and a<b and .01<sag<.05 and .85<=tint<=1
        stop=b
        if lo:
            assert 1.15<lo<hi<3.71 and 1.19<b-a<1.21
            windows.append((start*.01+(a+b)*.5,edge))
assert len(windows)==len(fence['posts'])>=40
assert np.allclose(windows,fence['posts'],atol=.007,rtol=0)
print('Sections',len(fence['bays']),'spans',sum(map(len,fence['bays'].values())),'openings',len(windows))
field = np.frombuffer(gzip.decompress((data/'surface.bin.gz').read_bytes()),dtype=np.uint8).reshape(3072,160,4)
assert np.all(field[:,:,0].max(axis=1)>18)
assert np.all(field.std(axis=(0,1))>4.)
print('Field',field.shape,'nonconstant channels',field.std(axis=(0,1)).round(1))
