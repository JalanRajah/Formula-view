from common import *
import pymupdf
from scipy.ndimage import maximum_filter1d
doc=pymupdf.open(root/'data/historychart.pdf')
a=doc[0].get_text().split('LAP 2')[0].splitlines()[3:]
a.insert(1,'0')
first={}
for i in range(0,len(a),3):
    m,s=a[i+2].split(':')
    first[int(a[i])]=60*int(m)+float(s)
r=np.load(out/'course.npy')
tree=cKDTree(r[:,:2]); L=len(r)
grid=[x['driver_number'] for x in get('position')[:22]]
order={q['driver_number']:q for q in get('session_result')}
drivers={x['driver_number']:x for x in get('drivers')}
retire={18:891,14:2281,23:3229,1:4064,10:4093,43:4324,77:5820}
rate=5
T=np.arange(0,5930.001,1/rate)
cars=[];meters=[];pits=[];tel=[]
def ease(x):
    u=np.clip(x,0,1)
    return u*u*(3-2*u)
def mk(n):
    l=lapdata(n)
    ls=[first[n]]+[x['lap_duration'] for x in l[1:] if x['lap_duration']]
    laps=np.round(np.cumsum(ls),3)
    rc=order[n]
    if rc['duration']:assert abs(laps[-1]+(10 if n==5 else 0)-rc['duration'])<.001
    end=retire.get(n,laps[-1])
    t,p=stream(n); t-=.45
    diff,j=tree.query(p[:,:2])
    tang=(r[(j+1)%L,:2]-r[(j-1)%L,:2])*.5
    ds=((p[:,:2]-r[j,:2])*tang).sum(axis=1)
    s=np.unwrap(j+np.clip(ds,-.6,.6),period=L)
    s-=np.round(s[t.searchsorted(0)]/L)*L
    # Suppress isolated position jumps and resample the timestamped map.
    s=median_filter(s,size=3,mode='nearest')
    raw=np.interp(T,t,s)
    tc,u=stream(n,True);tc-=.45
    # Discard out-of-range pedal samples before resampling.
    ok=u[:,2]<=100
    u[:,2]=np.interp(tc,tc[ok],u[ok,2])
    b=np.column_stack([np.interp(T,tc,u[:,k]) for k in range(5)])
    odo=np.r_[0,np.cumsum((b[1:,0]+b[:-1,0])/(7.2*rate))]
    err=raw-odo
    local=median_filter(err,size=35,mode='nearest')
    ss=smooth(odo+smooth(local+np.clip(err-local,-3.0,3.0),3.4),1.2)
    pp=[(x['lap_number'],x) for x in get('pit') if x['driver_number']==n]
    if n in (14,43):pp.append((len(laps),{}))
    for lap,q in pp:
        x=odo-np.interp(laps[lap-1],T,odo)
        w=ease((x+470)/250)*ease((490-x)/210)*(abs(T-laps[lap-1])<35)
        ss+=(lap*L+x-ss)*w
    offset=np.interp(laps,T,ss)-L*np.arange(1,len(laps)+1)
    if max(abs(offset))>96:print('offset!',n,[(i+1,round(z)) for i,z in enumerate(offset) if abs(z)>96])
    ss-=np.interp(T,np.r_[0,laps],np.r_[0,offset])
    residual=ss-odo
    filt=median_filter(residual,size=59,mode='nearest')
    ss=odo+np.clip(residual-filt,-6,6)+filt
    for j in range(2):
        # Respect transponder times even across the map-feed resets during SC.
        delta=np.diff(ss)-np.diff(odo)
        bad=maximum_filter1d(np.r_[False,abs(delta)>3.],size=43)
        ss[bad]=odo[bad]+smooth(ss-odo,13)[bad]
        error=np.interp(laps,T,ss)-L*np.arange(1,len(laps)+1)
        ss-=np.interp(T,np.r_[0,laps],np.r_[0,error])
    # Staggered grid. Stop the interpolation just before cars would disappear.
    ss+=(86-grid.index(n)*7.8-ss[0])*(1-ease(T/6))
    ss=np.maximum.accumulate(ss)
    ss[T>end+(0 if n in retire else 3)]=ss[T.searchsorted(end+(0 if n in retire else 3))]
    # Pit entries and transits (lap 36) are also visible on the position feed.
    stops=[]
    pit=np.zeros(len(T))
    for lap,q in pp:
        mid=laps[lap-1]
        x=ss-L*lap
        mask=ease((x+229)/97)*ease((332-x)/75)
        if not q:mask=ease((x+229)/97)
        pit+=mask
        stops.append([lap,round(mid,3),q.get('lane_duration'),q.get('stop_duration')])
    tyres=[]
    for x in get('stints'):
        if x['driver_number']!=n:continue
        if tyres and tyres[-1][1]==x['compound'][0] and x['lap_start']==37:continue
        tyres.append([x['lap_start'],x['compound'][0],x['tyre_age_at_start'] or 0])
    d=drivers[n]
    cars.append(dict(n=n,id=d['name_acronym'],first=d['first_name'],name=d['last_name'],team=d['team_name'],color=d['team_colour'],finish=list(order).index(n)+1,gap=rc['gap_to_leader'],end=float(end),laps=laps.tolist(),out=n in retire,stops=stops,tyres=tyres))
    b[:,3]=(b[:,3]>0);b[:,4]/=64
    tel.append(b)
    meters.append(ss);pits.append(pit)
    print(n,round(end,2),'max steps',round(max(np.diff(ss)),2),'max correction',round(max(abs(offset)),2),'speed',b[:,0].max(),flush=True)
for n in grid:mk(n)
s=np.array(meters);pit=np.array(pits)
# Estimate lateral separation. The public map has a shared racing line, not wheel coordinates.
lane=np.zeros_like(s)
for i,n in enumerate(grid):
    phase=T*.033+i*1.742
    lane[i]+=.32*np.sin(phase)+.09*np.sin(2.6*phase)
    for j in range(i):
        d=abs((s[i]-s[j]+L/2)%L-L/2)
        h=ease((19-d)/14)*(1-ease(abs(pit[i]-pit[j])*1.6))
        h*= (T<min(cars[i]['end'],cars[j]['end'])+2)
        if h.max()<.02:continue
        w=smooth(maximum_filter1d(h,9),1.9)
        # A consistent side throughout each encounter, also on reversing the timeline.
        side=(1 if i%2 else -1) if (i+j)%2 else (1 if i%3 else -1)
        lane[i]+=1.68*side*w
        lane[j]-=1.68*side*w
# Stabilise the two by two launch until the first braking zone.
for k in range(22):
    lane[k]=np.clip(lane[k],-2.38,2.38)
    lane[k]+=(1-ease((T-3)/4))*((1 if k%2 else -1)*2.5-lane[k])
    if cars[k]['out']:lane[k]+=ease((T-cars[k]['end']+3)/3)*(3-lane[k])
# Allow a lateral move out of the slipstream on the final straight.
for i,sign in [(0,-1),(7,1)]:lane[i]+=sign*1.68*ease((T-5876)/4)
# Resolve multi-car groups and retain a smooth line.
for _ in range(4):
    for i in range(22):
        for j in range(i):
            d=abs((s[i]-s[j]+L*.5)%L-L*.5)
            ok=(d<7)&(abs(pit[i]-pit[j])<.5)&(T<min(cars[i]['end'],cars[j]['end'])+1)
            if not ok.any():continue
            delta=lane[i]-lane[j]
            force=np.sign(delta+.0001)*np.maximum(0,2.32-abs(delta))*.52*ok
            lane[i]+=force;lane[j]-=force
    lane=smooth(lane,.96,axis=1)
# Keep separation after fitting to the available street width. Move the inner
# car further if the outer car is already against its lateral limit.
limit=np.interp(s%L,[0,300,350,1980,2150,2810,2980,4620,4710,5050,5220,L],[4.55,4.55,3.85,3.3,2.53,2.49,3.65,3.64,2.6,2.6,3.4,4.55])
lane=np.clip(lane,-limit,limit)
for _ in range(4):
    for i in range(22):
        for j in range(i):
            dx=abs((s[i]-s[j]+L/2)%L-L/2)
            ok=(dx<6.4)&(pit[i]<.25)&(pit[j]<.25)&(T<min(cars[i]['end'],cars[j]['end'])+1.5)
            if not ok.any():continue
            ix=np.flatnonzero(ok)
            sign=np.sign(lane[i,ix]-lane[j,ix]+1e-5)
            need=np.maximum(0,2.36-abs(lane[i,ix]-lane[j,ix]))
            a=np.minimum(need/2,limit[i,ix]-sign*lane[i,ix])
            b=np.minimum(need-a,limit[j,ix]+sign*lane[j,ix])
            lane[i,ix]+=sign*np.minimum(need-b,limit[i,ix]-sign*lane[i,ix])
            lane[j,ix]-=sign*b
    lane=smooth(lane,.76,axis=1)
lane=lane*(1-pit)+13.5*pit
for i,c in enumerate(cars):
    for lap,mid,_,stop in c['stops']:
        if lap==36 and c['n'] not in (30,43):continue
        j=round(mid*rate)
        j+=np.argmin(tel[i][j:j+90,0])
        if tel[i][j,0]<8:
            lane[i]+=pit[i]*4.92*(1-ease((abs(s[i]-s[i,j])-4)/17))
# Keep the left-to-right order consistent for the duration of a pass.
# Reversing that order when two cars are abreast would make them intersect.
ties=[]
for i in range(22):
    for j in range(i):
        dx=abs((s[i]-s[j]+L/2)%L-L/2)
        ix=np.flatnonzero((dx<5.9)&(pit[i]<.2)&(pit[j]<.2)&(T<min(cars[i]['end'],cars[j]['end'])))
        if not ix.size:continue
        for part in np.split(ix,np.where(np.diff(ix)>1)[0]+1):
            sign=1 if np.mean(lane[i,part]-lane[j,part])>=0 else -1
            ties.append((i,j,part,sign))
for repeat in range(15):
    for i,j,ix,sign in ties:
        need=np.maximum(0,2.29-(lane[i,ix]-lane[j,ix])*sign)
        a=np.minimum(need*.5,limit[i,ix]-sign*lane[i,ix])
        b=np.minimum(need-a,limit[j,ix]+sign*lane[j,ix])
        lane[i,ix]+=sign*np.minimum(need-b,limit[i,ix]-sign*lane[i,ix])
        lane[j,ix]-=sign*b
    if repeat<12:lane+=np.where(pit<.1,smooth(lane,.58,axis=1)-lane,0)
# Sample-major deltas packed by channel. 5 cm position, 10 cm lateral, 1 km/h speed.
chunks=[]
for i,c in enumerate(cars):
    a=tel[i]
    x=np.round(s[i]*20).astype('<i4')
    chunks.append(np.diff(x,prepend=0).astype('<i2').tobytes())
    for b in [lane[i]*10+30,a[:,0],a[:,1]+16*a[:,3]+32*(a[:,0]>=255.5),a[:,2],a[:,4]]:
        chunks.append(np.rint(b).astype('u1').tobytes())
(out/'telemetry.gz').write_bytes(gzip.compress(b''.join(chunks),compresslevel=8,mtime=0))
sc=[[round(stamp(x['date'])-.45,2),x['message']] for x in get('race_control') if x['message'] in ['SAFETY CAR DEPLOYED','SAFETY CAR IN THIS LAP','TRACK CLEAR']]
save('race',dict(rate=rate,count=len(T),grid=cars,sc=sc))
np.savez(out/'qa.npz',s=s,t=T,lane=lane,tel=np.array(tel))

