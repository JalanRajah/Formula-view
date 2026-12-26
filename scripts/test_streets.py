"""Check the new street layer against the complete fixed Baku course."""
from pathlib import Path
import json
import numpy as np
import shapely as sh

base=Path(__file__).resolve().parents[1]/'public'
plan=json.loads((base/'data/streets.json').read_text())
track=np.array(json.loads((base/'data/track.json').read_text()))
x0,yn,w,h=plan['bounds']
grid=np.array(plan['terrain'])*.1
widths=track[:,3]
footprints=[]
for osm,kind,d,top,height,ends,flat,faces in plan['blocks']:
    assert len(flat)==2*ends[-1] and 0<=min(faces)<=max(faces)<ends[-1]
    assert len(faces)%3==0 and height>0
    coords=np.reshape(flat,(-1,2))*.1
    rings=np.split(coords,ends[:-1])
    shape=sh.Polygon(rings[0],rings[1:])
    if not shape.is_valid:shape=shape.buffer(0)
    if not shape.is_empty:footprints.append(shape)

assert sum(plan['counts'].values())==len(plan['blocks']) and len(footprints)>1000
points=sh.points(track[:,:2])
tree=sh.STRtree(footprints)
ix=tree.nearest(points)
delta=sh.distance(points,np.array(footprints)[ix])-widths
print('Smallest footprint reserve outside road, metres',round(float(np.min(delta)),3))
assert delta.min()>1
# Use the exact triangles of Three.PlaneGeometry for the ground. Sample
# both wheel paths, edges and the extra strip used for the pit procession.
def floor(x,y):
    px=(x-x0)*(grid.shape[1]-1)/w
    py=(yn-y)*(grid.shape[0]-1)/h
    j,i=np.floor(px).astype(int),np.floor(py).astype(int)
    a,b=px-j,py-i
    r=grid[i,j]+a*(grid[i,j+1]-grid[i,j])+b*(grid[i+1,j]-grid[i,j])
    s=grid[i+1,j+1]+(1-a)*(grid[i+1,j]-grid[i+1,j+1])+(1-b)*(grid[i,j+1]-grid[i+1,j+1])
    return np.where(a+b<1,r,s)

direction=np.roll(track[:,:2],-1,axis=0)-np.roll(track[:,:2],1,axis=0)
direction/=np.linalg.norm(direction,axis=1)[:,None]
left=direction[:,::-1]*[-1,1]
indices=np.arange(len(track))
pit=np.where(indices<380,18.,np.where(indices<530,18-(indices-380)*11/150,np.where(indices>5750,np.minimum(18,7.8+(indices-5750)*.083),widths)))
reserve=[]
for frac in np.linspace(0,1,21):
    d=frac*(np.maximum(pit,widths)+widths)-widths
    pts=track[:,:2]+left*d[:,None]
    reserve.append(track[:,2]-floor(*pts.T))
print('Minimum ground clearance beneath asphalt, metres',round(float(np.min(reserve)),3))
assert np.min(reserve)>.05
print('Verified',len(footprints),'footprints and',np.size(reserve),'road samples')
