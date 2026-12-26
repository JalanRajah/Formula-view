"""Baku daylight architectural library, in metres. Run before detail_blender.py.

Osada's metric facade planes, stone arch cutouts, lathed columns and swept
cornices are in vegas_kit/fronts.py. Only its geometry functions are reused.
All placement, massing, palette and street furniture below are for Baku.
"""
from pathlib import Path
from collections import defaultdict
import math, json
import numpy as np
from scipy.spatial import cKDTree
import shapely as sh
from vegas_kit import fronts as g

ROOT = Path(__file__).resolve().parents[1]
cache = ROOT/'.cache'
cache.mkdir(exist_ok=True)
data = ROOT/'public/data'
blocks = json.loads((data/'streets.json').read_text())['blocks']
track = np.array(json.loads((data/'track.json').read_text()))
ribbon = cKDTree(track[:,:2])
library, placements = {}, defaultdict(list)
pl = g.Plane((0,0,0),(1,0,0))

def ink(h):
    c = np.frombuffer(bytes.fromhex(h),np.uint8)/255.
    return tuple(np.where(c < .04045,c/12.92,((c+.055)/1.055)**2.4))

cream='ead6b4'
sun='fff0cd'
trim='c9ad87'
soffit='8a735b'
iron='373a3b'
frame='5e5046'

def box(x,d,z,w,b,h,c):
    g.box('trim',(x,-d,z),(w,b,h),col=ink(c),bottom=True)

def bar(a,b,r,col=iron):
    g.beam('trim',pl.at(*a),pl.at(*b),r,col=ink(col))

def window(x,d,z,w,h,panes=3):
    box(x,d,z,w,.055,h,frame)
    # Three reflected sky bands plus the deep recess beneath the header.
    for i in range(panes):
        q=x+w*((i+.5)/panes-.5)
        for low,high,col in [(0,.57,'37474c'),(.57,.84,'70878d'),(.84,1,'293339')]:
            box(q,d+.04,z+.055+low*(h-.11),w/panes-.045,.035,(high-low)*(h-.11),col)
    box(x,d+.056,z+.56*h,w,.045,.043,'b79877')

def save(name):
    pts,tri,colors=[],[],[]
    for xyz,faces,tint in g.pieces:
        tri.extend((faces+len(pts)).tolist())
        pts.extend(xyz.tolist())
        colors.extend(np.broadcast_to(tint,xyz.shape).tolist())
    assert len(tri)>0 and np.isfinite(pts).all()
    library[name]=[np.round(pts,5).tolist(),tri,np.round(colors,5).tolist()]
    g.pieces.clear()

# Typical 3.2 m window axis and 3.6 m floor. Heights are matched to each house.
def sill(pediment):
    for x in [-.95,.95]:
        box(x,.094,.66,.143,.19,2.32,cream)
        box(x,.111,2.86,.23,.25,.15,sun)
    box(0,.15,.64,2.255,.34,.144,cream)
    box(0,.103,2.99,2.12,.23,.12,trim)
    box(0,.17,3.11,2.38,.36,.113,sun)
    if pediment:
        g.gable(pl,2.29,.32,3.22,ink(cream),depth=.158,d0=.05)
        for a in (-1,1):bar((1.18*a,3.23,.244),(0,3.55,.244),.072,sun)

sill(True)
save('pediment')
sill(False)
# Finely scaled cast iron gallery, limestone brackets and projecting sill.
box(0,.525,.485,2.58,1.11,.156,cream)
box(0,.52,.432,2.49,1.028,.061,soffit)
for x in (-.88,.88):
    bar((x,.09,.13),(x,.47,.84),.134,trim)
    box(x,.23,.28,.22,.45,.14,trim)
for x in (-1.23,1.23):
    for d in [.13,.43,.75,1.048]:box(x,d,.635,.04,.04,.922,iron)
    for y in [.711,1.543]:box(x,.57,y,.062,.995,.046,iron)
for x in np.linspace(-1.23,1.23,15):
    bar((x,.629,1.048),(x,1.565,1.048),.035)
for y in [.706,.871,1.391,1.546]:
    box(0,1.049,y,2.522,.053,.045,iron)
for j in range(7):
    x=1.054-j*.351
    links=[(x,.88,1.041),(x-.173,1.137,1.04),(x,1.39,1.04),(x+.173,1.137,1.04)]
    for a,b in zip(links,links[1:]+links[:1]):bar(a,b,.021,'564b38')
save('gallery')
# Ground-floor shop behind an arched arcade. The original author's function
# triangulates the cut-out (including the intrados) from a planar polygon.
g.arcade(pl,3.20,3.95,1,rise=.56,pier=.225,col=ink(cream),back=None,depth=.344)
g.columns(pl,[-1.399,1.399],2.32,.107,z=.14,d=.37,col=ink(trim),seg=8)
box(0,.157,3.826,3.205,.61,.164,cream)
box(0,.12,3.724,3.188,.48,.10,soffit)
box(0,.37,3.45,.24,.23,.32,sun)
for x in [-1.40,1.40]:
    box(x,.28,2.415,.405,.53,.13,cream)
    box(x,.29,.02,.33,.5,.20,soffit)
save('portico')
for i,c in enumerate(['245047','8b3930','23435a','ae844e']):
    for j in range(9):
        x=-1.44+j*.32
        col=c if j%2==0 or i==2 else ('dbc7a7' if i==1 else 'ecddbd')
        p=[pl.at(x+dx,z,d) for dx,z,d in [(-.16,3.27,.091),(.16,3.27,.091),(.16,2.83,1.14),(-.16,2.83,1.14)]]
        g.add('canvas',p,[[0,1,2],[0,2,3]],col=ink(col))
        box(x,1.135,2.67,.319,.021,.166,col)
    for x in [-1.35,1.35]:bar((x,2.29,.055),(x,2.812,1.124),.046)
    box(0,.089,3.25,2.973,.27,.15,frame)
    save('shade'+str(i))

# Enclosed timber bay window (shushabənd) and a projecting metal cap.
box(0,.50,.43,2.58,1.03,2.72,'684231')
for j in (-1,0,1):
    window(j*.806,1.016,.69,.774,2.14,2)
for x in (-1,1):
    for j in range(3):box(x*1.291,.186+j*.31,.72,.055,.253,1.98,'4e6569')
    bar((x*.88,.055,.08),(x*.88,.437,.91),.165,'6f4a34')
for y,c in [(.41,'52362a'),(.54,'935f3e'),(2.86,'a17c56'),(3.13,'835b44'),(3.25,'485657')]:
    box(0,.542,y,2.74,1.167,.12,c)
save('timber')
# Pale metal roofs, skylights, vent housings. Use the same metres on every LOD.
for i,col in enumerate(['b0b7b5','9a624f','8f9a96']):
    g.loft('roof',g.rect(0,0,12,8),[(0,0),(.06,.145),(-3.68,2.17)],col=[ink('696a61'),ink(col)],close_top=True)
    for side in [-1,1]:
        for x in range(-5,6):
            bar((x,.169,side*4.035),(x*min(1.,2.3/max(1,abs(x))),2.18,side*.32),.034,'73766e')
        for x in [-1,1]:bar((x*6.04,.164,side*4.04),(x*2.32,2.173,side*.32),.08,'666d6f')
    box(-2.12,1.03,1.56,.59,.58,1.20,cream)
    box(-2.12,1.03,2.71,.77,.69,.15,'6d6c62')
    save('roof'+str(i))
box(0,0,.012,3.66,2.06,.173,'5a6060')
box(0,0,.169,3.45,1.92,1.38,'acaca0')
for s in [-1,1]:
    for y in range(6):box(0,.97*s,.4+y*.136,3.2,.093,.071,'51595a')
    g.lathe('fan',(s*.84,0,1.543),[(.701,0),(.70,.124),(.62,.16),(.611,.044)],10,ink('686e70'))
    g.cap('fan',sh.Point(s*.84,0).buffer(.629,quad_segs=4),1.61,ink('303a40'))
    for v in range(4):
        ang=v*math.pi/4
        bar((s*.84+math.cos(ang)*.63,1.72,.63*math.sin(ang)),(s*.84-math.cos(ang)*.63,1.72,-.63*math.sin(ang)),.051,'878a89')
save('rooftop')
# Recessed timber storefront surrounds and canvas shades on medieval climb.
for x in [-1.41,1.41]:
    box(x,.109,0,.26,.24,3.96,trim)
    for j in range(7):box(x,.157,.18+j*.486,.37,.25,.432,cream)
box(0,.126,3.762,3.195,.41,.192,sun)
save('ashlar')

# Loop-independent instance data in survey coordinates (east, north, elevation).
def place(name,xy,z,yaw,sx=1,sy=1,sz=1,tone=0):
    placements[name].append([round(float(v),4) for v in [*xy,z,yaw,sx,sy,sz]]+[int(tone)])
def polygon(b):
    xy=np.array(b[6]).reshape(-1,2)*.1
    rings=np.split(xy,b[5][:-1])
    return sh.Polygon(rings[0],rings[1:]).buffer(0)
houses=[polygon(b) for b in blocks]
index=sh.STRtree(houses)
used=set()
clearance=999.
for no,(osm,k,near,top,height,ends,xy,_) in enumerate(blocks):
    if near>430:continue
    poly=houses[no]
    if poly.is_empty:continue
    ring=np.array(xy).reshape(-1,2)[:ends[0]]*.1
    assert sh.is_ccw(sh.LinearRing(ring))
    # Avoid floating rooftop equipment and preserve the open courts.
    hull=sh.oriented_envelope(poly)
    a,b,c=np.array(hull.exterior.coords)[:3]
    if np.linalg.norm(c-b)>np.linalg.norm(b-a):a,b,c=b,c,a
    angle=math.atan2(*(b-a)[::-1])
    centre=np.array(hull.centroid.coords[0])
    w=np.linalg.norm(b-a)
    l=hull.area/w
    if osm%5 and 6.9<w<51 and l>=4.9 and poly.area/hull.area>.78 and height<35:
        for f in (.976,.9,.8):
            if not poly.covers(sh.Polygon(g.rect(*centre,w*f,l*f,angle))):continue
            place('roof'+str(osm%3),centre,top-.064,angle,w*f/12,l*f/8,min(1.45,.115*l))
            break
        else: w=0
        if w:used.add(no)
    if no not in used and near<280:
        for n in range(1+int(poly.area>800)+int(poly.area>2300)):
            pt=np.array(poly.representative_point().coords[0])+np.array([math.cos(angle),math.sin(angle)])*5*n
            if poly.covers(sh.Polygon(g.rect(*pt,3.86,2.16,angle))):
                place('rooftop',pt,top-.01,angle)
    if near>71 or k>=4:continue
    floors=max(1,math.floor(height/3.6+.5))
    base=top-height
    for a,b in zip(ring,np.roll(ring,-1,axis=0)):
        span=np.linalg.norm(b-a)
        if span<3.7:continue
        wall,_=g.on_edge(a,b,base)
        yaw=math.atan2(wall.r[1],wall.r[0])
        count=max(1,math.floor(span/3.19+.5))
        shop=floors>=3 and span>6
        floor0=base+4.12 if shop else base
        story=(top-floor0)/(floors-int(shop))
        for n in range(count):
            plane,_=g.on_edge(a,b,base,(n+.5)/count,.02)
            x=plane.o[:2]
            d,j=ribbon.query(x)
            if d>73 or (track[j,:2]-x)@plane.n[:2]<.10*d:continue
            if not index.query(sh.Point(x+plane.n[:2]*.89),predicate='within').size==0:continue
            # Leave a metre clear for mesh posts even at the deepest awning.
            bounds=[plane.at(dx,0,1.2)[:2] for dx in [-span/count/2,0,span/count/2]]
            dd,jj=ribbon.query(bounds)
            free=(dd-track[jj,3]).min()
            if free<1.05:continue
            clearance=min(clearance,free)
            tone=osm%6
            def put(name,z,sy=1):place(name,x,z,yaw,span/count/3.2,sy,1,tone)
            if shop:
                if osm%4 in (0,2):
                    put('portico',base,4.12/4.01)
                else:
                    put('ashlar',base)
                    if (n+osm)%5!=1:put('shade'+str((osm//13)%4),base)
            if d>57:continue
            for i in range(min(5,floors-int(shop))):
                z=floor0+story*i
                if (osm+i)%4==0 and i==0 and n%4==1 and 2300<j<4240:part='timber'
                elif (osm+n)%3==0 and i<3:part='gallery'
                elif (n+i)%2==0 or i==0:part='pediment'
                else:continue
                put(part,z,story/3.6)

assert set(placements)==set(library),(set(placements),set(library))
(cache/'fronts.json').write_text(json.dumps(library,separators=(',',':')))
(data/'fronts.json').write_text(json.dumps(placements,separators=(',',':')))
print('Prototype counts', {k:len(v) for k,v in placements.items()})
print('Bays/roofs:', sum(map(len,placements.values())), 'Minimum road reserve:', round(clearance,3))
