from common import *
from scipy.signal import find_peaks
# Average clean flying laps on arc length, anchoring every lap to a common control line.
t,p=stream(63)
L=6003
laps=lapdata(63)
ring=[]
for i in [*range(2,28),*range(40,50)]:
    a,b=[stamp(l['date_start']) for l in laps[i:i+2]]
    q=p[(t>=a-1.9)&(t<=b+1.9)]
    dist=length(q[:,:2])
    cuts=np.flatnonzero((q[1:,0]>0)&(q[:-1,0]<=0)&(np.abs(q[:-1,1])<4))
    if len(cuts)!=2:continue
    x=[np.interp(0,q[j:j+2,0],dist[j:j+2]) for j in cuts]
    if not 5900<x[1]-x[0]<5980: continue
    s,j=np.unique(dist,return_index=True)
    ring.append(CubicSpline(s,q[j])(np.linspace(*x,L,endpoint=False)))
assert len(ring)>10
r=np.median(ring,axis=0)
for i in range(3):r[:,i]=smooth(r[:,i],5.4 if i<2 else 18,mode='wrap')
r[(np.arange(L)<250)|(np.arange(L)>L-168),2]=0
r[:,2]=smooth(r[:,2],14,mode='wrap')
def angle(q):return np.arctan2(q[:,1],q[:,0])
vec=np.roll(r[:,:2],-3,axis=0)-np.roll(r[:,:2],3,axis=0)
curv=np.angle(np.exp(1j*(angle(np.roll(vec,-9,axis=0))-angle(np.roll(vec,9,axis=0)))))
peaks=find_peaks(np.abs(curv),distance=40,prominence=.049)[0]
print(len(ring),length(r[:,:2])[-1])
for j in peaks:print(j,r[j].round(1).tolist(),round(np.degrees(curv[j]).item(),1))
print('straight',[(i,r[i].round(2).tolist()) for i in range(-350,350,50)])
np.save(out/'course.npy',r)
save('track',r[::3].round(3).tolist())

