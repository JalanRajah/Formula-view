import time,pathlib,sys,concurrent.futures as cf,json
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'.vendor'))
import requests
base=pathlib.Path(__file__).resolve().parents[1]/"data"
base.mkdir(parents=True,exist_ok=True)
key=11377
def fetch(name):
    p=base/(name+'.json')
    if p.exists():return
    url=f'https://api.openf1.org/v1/{name.split("-")[0]}?session_key={key}'
    if '-' in name: url+='&driver_number='+name.split('-')[1]
    for k in range(3):
        try:
            r=requests.get(url,timeout=55)
            if r.ok:
                o=r.json()
                if o:
                    print(name, len(r.content),len(o),flush=True)
                    p.write_bytes(r.content)
                    return
            print(name,r.status_code, r.text[:120],flush=True)
            if r.status_code==404: return
        except Exception as e:print(name,str(e),flush=True)
        time.sleep(5+10*k)
if __name__=='__main__':
    names=sys.argv[1:] or 'drivers laps race_control session_result pit stints position'.split()
    if len(sys.argv)==1 and not (base/'historychart.pdf').exists():
        pdf=requests.get('https://www.fia.com/sites/default/files/2026_15_aze_f1_r0_timing_racehistorychart_v01.pdf', timeout=40)
        pdf.raise_for_status()
        assert pdf.content.startswith(b'%PDF')
        (base/'historychart.pdf').write_bytes(pdf.content)
    if names[0] in ['location','car_data']:
        names=[names[0]+'-'+str(d['driver_number']) for d in json.loads((base/'drivers.json').read_bytes())]
    with cf.ThreadPoolExecutor(3) as pool:
        for name in names:
            pool.submit(fetch,name)
            time.sleep(2.3 if len(names)>10 else .92)
    missing=[n for n in names if not (base/(n+'.json')).exists()]
    if missing:raise SystemExit('Incomplete downloads: '+', '.join(missing))

