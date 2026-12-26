"""Reconstruct the seaside district from OSM. Does not alter race coordinates.
Run python3 scripts/baku_streets.py [Baku.osm.pbf] in the project root.
Requires osmium shapely>=2.1 scipy mapbox-earcut numpy pillow.
"""
import json, sys, urllib.request
from pathlib import Path
from collections import Counter
import numpy as np
import osmium
import shapely as sh
import mapbox_earcut as ear
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from PIL import Image, ImageDraw, ImageFilter, ImageChops

base=Path(__file__).resolve().parents[1]/'public'
credit='© OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright'
url='https://download.bbbike.org/osm/bbbike/Baku/Baku.osm.pbf'
archive = base.parent/'maps/Baku.osm.pbf'
pbf=Path(sys.argv[1]) if len(sys.argv)>1 else archive if archive.exists() else Path('cache/Baku.osm.pbf')
if not pbf.exists():
    pbf.parent.mkdir(exist_ok=True, parents=True)
    urllib.request.urlretrieve(url,pbf)
ways=[]; trees=[]; course=set()
# A closed way cannot represent apartment blocks with interior courts.
# libosmium joins outer member ways and assigns holes to their correct shell.
relations=[]
RELATION=100_000_000_000
class Courtyards(osmium.SimpleHandler):
    def area(self,area):
        if area.from_way() or 'building' not in area.tags:return
        for ring in area.outer_rings():
            first=ring[0]
            if not (49.803<first.lon<49.874 and 40.347<first.lat<40.390):continue
            def coords(r):return np.array([(p.lon,p.lat) for p in r])
            relations.append((area.orig_id()+RELATION,dict(area.tags),
                              coords(ring),[coords(h) for h in area.inner_rings(ring)]))
Courtyards().apply_file(str(pbf),locations=True)

class Reader(osmium.SimpleHandler):
    def relation(self,r):
        if r.id==11266687:
            course.update(m.ref for m in r.members if m.type=='w' and m.ref!=1513267145)
    def node(self,n):
        if 49.804<n.location.lon<49.87 and 40.347<n.location.lat<40.390 and n.tags.get('natural')=='tree':
            trees.append([n.location.lon,n.location.lat])
    def way(self,w):
        if len(w.nodes)<2: return
        p=w.nodes[0]
        if not (49.803<p.lon<49.874 and 40.347<p.lat<40.390):return
        d={k:v for k,v in w.tags if k in ('highway','building','natural','amenity','landuse','leisure','lanes','height','building:levels','roof:shape','water','historic','tunnel')}
        if d:ways.append((w.id,d,np.array([[n.lon,n.lat] for n in w.nodes])))
Reader().apply_file(str(pbf),locations=True)
track=np.array(json.loads((base/'data/track.json').read_text()))
ribbon=cKDTree(track[:,:2])
# Map registration in a local metric plane. Match road centres, never pit lane.
def xy(a): return (a-[49.855149,40.373414])*[84923,111045]+[369,65]
samples=np.vstack([np.asarray(sh.segmentize(sh.LineString(xy(a)),3).coords) for u,_,a in ways if u in course])
transform=np.eye(3,2)
def register(a): return a@transform[:2]+transform[2]
for _ in range(60):
    dist,j=ribbon.query(register(samples))
    ok=dist<np.clip(np.percentile(dist,90)*2,9,36)
    transform=np.linalg.lstsq(np.c_[samples[ok],np.ones(ok.sum())],track[j[ok],:2],rcond=None)[0]
print('Reference road centre to race centre distance percentiles (m)',np.percentile(dist,[50,90,99]).round(1))
assert np.median(dist)<5 and .95<np.linalg.det(transform[:2])<1.05
ways=[(u,t,register(xy(a))) for u,t,a in ways]
trees=register(xy(np.array(trees)))

# Variable road reserve. Dedicated meshes own the pit area, stands and castle.
direction=np.roll(track[:,:2],-2,axis=0)-np.roll(track[:,:2],2,axis=0)
direction/=np.linalg.norm(direction,axis=1)[:,None]
left=direction[:,::-1]*[-1,1]
s=np.arange(len(track))
edges=[]
for side in (1,-1):
    r=track[:,3]+np.where((s>2430)&(s<4010),2.8,4.8)
    if side>0:
        r[(s>5700)|(s<390)]=43
        r[(s>390)&(s<535)]=24
        r[(s>2540)&(s<3020)]=29
    else:
        r[(s>5780)|(s<270)]=37
        r[(s>2720)&(s<2860)]=26
    for start,sign in [(376,-1),(525,-1),(1420,-1),(1790,-1),(2430,-1),(3130,-1),(3935,1),(4320,-1),(5440,-1)]:
        if side==sign:r[abs(s-start)<54]=np.maximum(r[abs(s-start)<54],24)
    edges.append(track[:,:2]+left*r[:,None]*side)
reserved=sh.union_all([sh.Polygon(np.vstack([edges[0][i:i+12],edges[1][i:i+12][::-1]])).buffer(0) for i in range(0,len(track)-1,11)])
reserved=reserved.union(sh.LineString(track[:,:2]).buffer(6)).simplify(.25)
# The hand-built Parliament and Hilton are aligned to the pit axis.
def pit(a,b,c,d):
    return sh.Polygon([track[0,:2]+direction[0]*x+left[0]*y for x,y in [(a,c),(b,c),(b,d),(a,d)]])
reserved=sh.union_all([reserved,pit(-54,137,20,102),pit(-172,-73,28,103)])
sh.prepare(reserved)

# Terrain is an interpolated skirt below the race surface (not survey heights).
x0,yn,width,height=-2640,1190,4096,3000
step=12
X,Y=np.meshgrid(np.linspace(x0,x0+width,343),np.linspace(yn,yn-height,251))
D,J=ribbon.query(np.stack([X,Y],axis=-1))
Z=track[J,2]
fade=np.clip((D-22)/156,0,1)
Z=(1-fade)*Z+fade*gaussian_filter(Z,8)
Z*=np.clip((590-D)/380,0,1)
Z=gaussian_filter(Z,.67)-1.32
# No terrain poking through either of the adjacent straights or descents.
Z=np.minimum(Z,np.where(D<26,track[J,2]-1.19,100))
def ground(p):
    i,j=np.rint((p-[x0,yn])*[342/width,-250/height]).astype(int)
    return Z[np.clip(j,0,250),np.clip(i,0,342)]

# Streets, footpaths, quays, trees and baked building contact shadows.
def pixels(a):return [tuple(x) for x in np.rint((np.asarray(a)-[x0,yn])*[1,-1]).astype(int).tolist()]
im=Image.new('RGB',(width,height),'#b4a998')
land=ImageDraw.Draw(im)
coast=sh.line_merge(sh.MultiLineString([a for u,t,a in ways if t.get('natural')=='coastline' and not np.allclose(a[0],a[-1])]))
for seg in sh.get_parts(coast):
    a=np.array(seg.coords)
    if a[:,0].max()<0 or len(a)<40:continue
    if a[0,0]>a[-1,0]:a=a[::-1]
    pts=pixels(a)
    land.polygon(pts+[(pts[-1][0],height+800),(pts[0][0],height+800)],'#1c778b')
    land.line(pts,'#629e9e',13)
    land.line(pts,'#dbc7aa',6)
green=[]
roads=[]
for u,t,a in ways:
    b=pixels(a)
    if t.get('leisure') in ('park','garden','pitch') or t.get('landuse') in ('grass','forest','recreation_ground') or t.get('natural') in ('grassland','wood','scrub'):
        if len(b)<3:continue
        land.polygon(b,['#768353','#81955d','#919858'][u%3])
        green.append(sh.Polygon(a).buffer(0))
    elif t.get('natural')=='water' and len(b)>2:land.polygon(b,'#5b9ca0')
    elif t.get('amenity')=='parking' and len(b)>2:land.polygon(b,'#908d84')
    elif 'highway' in t and t.get('tunnel')!='yes':
        road=t['highway']
        size={'primary':13,'trunk':14,'secondary':11,'tertiary':9,'residential':6,'service':4,'pedestrian':5,'steps':2,'unclassified':6,'footway':2}.get(road,2)
        roads.append((b,size,road in ('pedestrian','footway','path','steps','cycleway')))
roads.sort(key=lambda a:a[1])
for b,w,path in roads:land.line(b,'#cebfaa' if path else '#c7b9a5',w+3)
for b,w,path in roads:land.line(b,'#d6ccb5' if path else ('#838080' if w>=9 else '#918b85'),w,joint='curve')
for b,w,path in roads:
    if w>10:land.line(b,'#a29c92',1)
shadow=Image.new('L',im.size,255)
shade=ImageDraw.Draw(shadow)
blocks=[]
stats=Counter()
def val(t,key):
    try:return float(t[key].split(';')[0].replace('m','').strip())
    except (ValueError,KeyError):return 0.
def dec(x):return round(float(x),1)
footprints=[]
relation_count=0
mapped=[(u,t,register(xy(r)),[register(xy(q)) for q in h]) for u,t,r,h in relations]
previous=None
for u,t,a,inner in ([(u,t,a,[]) for u,t,a in ways]+mapped):
    if t.get('building','no') in ('no','roof','construction','ruins','bridge') or u in (152809510,152192792,822375068) or len(a)<4 or not np.allclose(a[0],a[-1]): continue
    p=sh.Polygon(a,inner).buffer(0)
    if u>=RELATION:
        # A few member outlines are also tagged as standalone buildings.
        if previous is None: previous=sh.STRtree(footprints)
        overlap=previous.query(p,predicate='intersects')
        if overlap.size:p=p.difference(sh.union_all(previous.geometries[overlap]))
        if not p.is_empty and p.area<70:continue
    if p.is_empty:continue
    mid=np.array(p.centroid.coords[0])
    dist,j=ribbon.query(mid)
    if dist>1000:continue
    old=2550<j<4190
    num=val(t,'height')
    lv=val(t,'building:levels')
    own='height' if num else 'levels' if lv else 'inferred'
    if not num:
        if not lv:lv=1 if p.area<54 else 2+(u%3) if old or p.area<225 else 3+(u%4) if p.area<950 else 4+(u%6)
        num=lv*3.37+1.1
    if sh.intersects(reserved,p):
        p=p.difference(reserved)
    for poly in sh.get_parts(p):
        if poly.geom_type!='Polygon' or poly.area<max(23,dist*.105):continue
        poly=sh.orient_polygons(poly.simplify(.47 if dist<85 else 1.6))
        b=np.array(poly.exterior.coords[:-1])
        if len(b)<3:continue
        h=dec(min(196,max(3.1,num)))
        if dist>770:
            land.polygon(pixels(b),'#a89786')
            continue
        if u>=RELATION:relation_count+=1
        stats[own]+=1
        footprints.append(poly)
        d,jj=ribbon.query(b)
        near=int(d.min())
        raw=ground(mid)
        y=track[jj[d.argmin()],2]-.26 if near<35 else raw+.36
        top=dec(max(y+h,raw+3.5))
        kind=(u%4 if old or h<33 else (4+u%2 if h>43 or u%2 else u%4))
        # Triangulate concave roofs including courtyard holes.
        rings=[b]+[np.asarray(inside.coords[:-1]) for inside in poly.interiors if inside.length>23]
        sizes=np.cumsum([len(r) for r in rings],dtype=np.uint32)
        pts=np.concatenate(rings)
        triangles=ear.triangulate_float64(pts,sizes).tolist()
        blocks.append([u,kind,near,top,dec(h),sizes.tolist(),np.rint(10*pts).astype(int).flatten().tolist(),triangles])
        # Far, broad penumbra. The close shot has live WebGL shadows.
        ext=b+np.array([1.22,.88])*min(h,90)
        shade.polygon(pixels(ext),187)
        for m in range(len(b)):
            shade.polygon(pixels(np.stack([b[m-1],b[m],ext[m],ext[m-1]])),187)
        shade.polygon(pixels(b),132)
        shade.line(pixels(np.vstack([b,b[0]])),146,3)

woods=sh.union_all(green)
occupied=sh.union_all(footprints)
sh.prepare(occupied)
sh.prepare(woods)
rng=np.random.default_rng(11266687)
# Fill mapped green spaces only. These canopy positions are illustrative.
parks=rng.uniform([x0,yn-height],[x0+width,yn],(131000,2))
parks=parks[sh.contains_xy(woods,parks[:,0],parks[:,1])]
plants=[]
for i,(p,(d,j)) in enumerate(zip(np.vstack([trees,parks]),zip(*ribbon.query(np.vstack([trees,parks]))))):
    if d>825 or d<18 or sh.contains_xy(reserved,*p) or sh.contains_xy(occupied,*p): continue
    x,y=pixels([p])[0]
    r=int(rng.integers(2,6))
    shade.ellipse((x,y-r*2,x+r*2+3,y+1),164)
    land.ellipse((x-r,y-r,x+r,y+r),['#5e713b','#73874d','#4c653e'][i%3])
    if 28<d<315 and (i<len(trees) or i%3==0):
        plants.append([dec(p[0]),dec(p[1]),dec(ground(p)-.9),r*2+2])
# The sea is drawn from the physical shoreline here. A varying shallow band,
# wind streaks and multi-scale colour breakup run out to deeper water.
from scipy.ndimage import distance_transform_edt, zoom
ground_rgb=np.array(im)
wet=(ground_rgb==[28,119,139]).all(axis=-1)
pos_y,pos_x=np.where(wet)
depth=distance_transform_edt(wet)[wet].astype('f')
rng=np.random.default_rng(144)
def noise(span_y,span_x):
    a=rng.standard_normal((round(height/span_y),round(width/span_x)),dtype='f')
    return zoom(a,(height/a.shape[0],width/a.shape[1]),order=1,grid_mode=True,mode='reflect')[wet]
silt=noise(110,149)*.5+noise(37,78)*.25+noise(14,26)*.11
chop=noise(3,13)*.35+noise(1,6)*.25
factor=(np.exp(-depth/147)*.72+np.exp(-depth/16)*.18+silt*.16).clip(0,1)
deep=np.array([20,88,117],dtype='f')
shelf=np.array([61,142,148],dtype='f')
delta=3.8*silt+chop*7.5+np.exp(-depth/2.65)*21.
ground_rgb[wet]=(deep+(shelf-deep)*factor[:,None]+delta[:,None]).clip(0,255).astype('u1')
im=Image.fromarray(ground_rgb)
print('Relation buildings:',relation_count,'Caspian pixels:',len(pos_x),flush=True)
shadow=shadow.filter(ImageFilter.GaussianBlur(1.4))
im=ImageChops.multiply(im,shadow.convert('RGB'))
im.save(base/'surfaces/district.jpg',quality=92,subsampling=0)
data=dict(credit=credit,source=url,relationOffset=RELATION,counts=stats,bounds=[x0,yn,width,height],terrain=np.rint(Z*10).astype(int).tolist(),blocks=blocks,trees=plants)
(base/'data/streets.json').write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False))
print(len(roads),'ways',len(blocks),'buildings',stats,len(plants),'tree models',len(parks),'park samples')
