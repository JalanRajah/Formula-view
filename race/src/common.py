from pathlib import Path
import sys, json, gzip,datetime
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'.vendor'))
import numpy as np
from scipy.ndimage import gaussian_filter1d as smooth, median_filter
from scipy.spatial import cKDTree
from scipy.interpolate import CubicSpline, PchipInterpolator
out=root/'build'
out.mkdir(exist_ok=True)
def get(name):return json.loads((root/'data'/(name+'.json')).read_bytes())
def save(name,obj):(out/(name+'.json')).write_text(json.dumps(obj,separators=(',',':'),ensure_ascii=False),encoding='utf8')
epoch=datetime.datetime.fromisoformat(get('laps')[0]['date_start'])
def stamp(iso):return round((datetime.datetime.fromisoformat(iso)-epoch).total_seconds(),4)
def stream(n,car=False):
    rows=get(('car_data-' if car else 'location-')+str(n))
    fields=('speed','n_gear','throttle','brake','rpm') if car else ('x','y','z')
    a=np.array([[stamp(r['date'])]+[r[k] or 0 for k in fields] for r in rows if '2026-09-26T11:03:45'<r['date']<'2026-09-26T12:43:30'],float)
    t,ix=np.unique(a[:,0],return_index=True)
    p=a[ix,1:]
    if car:return t,p
    c,s=np.cos(.397),np.sin(.397)
    p=(p-[1060,-593,-245])*.1
    p[:,:2]=p[:,:2]@np.array([[c,-s],[s,c]])
    return t,p
def lapdata(n):return [l for l in get('laps') if l['driver_number']==n]
def length(x):return np.r_[0,np.cumsum(np.linalg.norm(np.diff(x,axis=0),axis=1))]

