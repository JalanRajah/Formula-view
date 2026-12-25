from common import *
meta=json.loads((out/'race.json').read_bytes())
num=meta['count']
buf=gzip.decompress((out/'telemetry.gz').read_bytes())
drivers=meta['grid']
assert len(buf)==22*num*7 and len(drivers)==22
assert sorted(q['finish'] for q in drivers)==list(range(1,23))
assert len(meta['sc'])==6
ts=np.arange(num)/meta['rate']
s=[];y=[];err=[]
for i,q in enumerate(drivers):
    off=i*num*7
    def channel(i):
        return np.frombuffer(buf,'u1',num,off+(2+i)*num).astype(float)
    x=np.cumsum(np.frombuffer(buf,'<i2',num,off)).astype(float)*.05
    l=(channel(0)-30)/10
    speed=channel(1)+256*((channel(2).astype(int)&32)>0)
    assert 0<speed.max()<380 and channel(3).max()<=102
    assert x.min()>-120 and np.diff(x).min()>=0
    err.extend(np.abs(np.interp(q['laps'],ts,x)-6003*np.arange(1,len(q['laps'])+1)))
    if not q['out']:
        assert len(q['laps'])==51
        assert abs(q['end']+(10 if q['id']=='BOR' else 0)-5882.143-q['gap'])<.001
    s.append(x);y.append(l)
print('Finish:',[(q['id'],q['finish']) for q in sorted(drivers,key=lambda d:d['finish'])])
print('Timing:',len(err),'lap crossings; max error in metres',max(err))
assert max(err)<.08
pairs=0
for i in range(22):
    for j in range(i):
        close=(abs((s[i]-s[j]+3001.5)%6003-3001.5)<5)&(abs(y[i]-y[j])<1.96)&(ts<min(drivers[k]['end'] for k in [i,j]))
        if close.any():
            print('Proximity samples',drivers[i]['id'],drivers[j]['id'],int(close.sum()),ts[close][0])
            pairs+=close.sum()
print('Total proximity samples',pairs)
print('Assembled',len(drivers),'drivers;',sum(not q['out'] for q in drivers),'finishers;',sum(len(q['stops']) for q in drivers),'pit passages incl. retirements')

