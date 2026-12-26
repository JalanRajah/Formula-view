"""Bake non-colour road data. No generated racing actions or edits to traces.
RGBA channels are relative tyre density, braking, street enclosure, and lateral
car spread. They describe a typical race surface, not historical skidmarks."""
import gzip
import json
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d
from scipy.spatial import cKDTree
ROOT=Path(__file__).resolve().parents[1]
data=ROOT/'public/data'
track=np.array(json.loads((data/'track.json').read_text()))
streets=json.loads((data/'streets.json').read_text())
race=json.loads((data/'race.json').read_text())
raw=(data/'telemetry.bin').read_bytes()
N=len(track)
assert N==6003
ROWS,COLS=3072,160
hist=np.zeros((ROWS,COLS))
brake=np.zeros_like(hist)
tot=0
for d in race['drivers']:
    n=d['size']
    def channel(i,t):
        return np.frombuffer(raw,t,n,d['offset']+n*i).astype(float)
    pos=channel(0,'<f4')
    side=channel(4,'<i2')*.01
    speed=channel(6,'<u2')
    pedal=channel(12,'u1')*.01
    # Equal distance steps prevent slow cars skewing the line. Exclude first
    # lap, SC excursions, stops and the pit branch, including both transitions.
    s=np.arange(N,pos[-1],1.0)
    t=np.interp(s,pos,np.arange(n))
    def at(v):return np.interp(t,np.arange(n),v)
    dx=at(side)
    within=(at(speed)>43)&(np.abs(dx)<track[s.astype(int)%N,3]-.84)&(t<race['hz']*d['end'])
    for a,b in race['sc']:
        within &= (t<a*race['hz']) | (t>b*race['hz'])
    s,dx,p=s[within],dx[within],at(pedal)[within]
    tot+=len(s)
    row=np.floor(s/N*ROWS).astype(int)%ROWS
    for ty in [-.795,.795]:
        col=np.floor((dx+ty+10)*COLS/20).astype(int).clip(0,COLS-1)
        np.add.at(hist,(row,col),1.)
        np.add.at(brake,(row,col),p)
def blur(field,x,y):
    return gaussian_filter(field,(x,y),mode=('wrap','nearest'))
def norm(field):
    return field/np.maximum(1,field.sum(1,keepdims=True))
polyline=track[:,:2]
corners=[]
for _,_,near,top,height,ends,flat,_ in streets['blocks']:
    if near>100:continue
    ring=np.array(flat).reshape(-1,2)[:ends[0]]*.1
    for a,b in zip(ring,np.roll(ring,-1,axis=0)):
        for v in np.arange(0,1,2./max(.01,np.linalg.norm(a-b))):
            corners.append([*(a+(b-a)*v),min(height,45.)])
corners=np.asarray(corners)
tree=cKDTree(corners[:,:2])
idx=np.rint((np.arange(ROWS)+.5)*N/ROWS).astype(int)%N
tangent=polyline[(idx+1)%N]-polyline[(idx-1)%N]
across=tangent[:,::-1]*[-1,1]/np.linalg.norm(tangent,axis=1)[:,None]
samples=polyline[idx,None,:]+across[:,None,:]*np.linspace(-10,10,COLS)[None,:,None]
dist,near=tree.query(samples)
shade=np.arctan(corners[near,2]/np.maximum(2,dist))*.64
shade=blur(shade,2,6)
rubber=norm(blur(hist,.85,1.65))
braking=blur(brake,1.,2.35)/np.maximum(1.,blur(hist,1.,2.35))
spread=norm(blur(hist,1.8,8.8))
out=np.stack((1-np.exp(-rubber*20),braking*(1-np.exp(-rubber*23)),shade,spread*24),-1)
field=np.rint(out.clip(0,1)*255).astype('u1')
assert field.shape==(ROWS,COLS,4) and tot>4000000 and field[:,:,1].max()>200
target=data/'surface.bin.gz'
target.write_bytes(gzip.compress(field.tobytes(),compresslevel=9,mtime=0))
print(tot,'one-metre observations,',len(corners),'facade samples,',target.stat().st_size,'bytes')
