"""Fit Osada's fence layout to the Baku street width and sector breaks.
Marshal/photographer access points reflect the reconstructed service pockets,
not an inventory of deployed 2026 race hardware.
"""
from pathlib import Path
import json
from types import SimpleNamespace
import numpy as np
from vegas_kit.fence import layout

base=Path(__file__).resolve().parents[1]/'public/data'
track=np.asarray(json.loads((base/'track.json').read_text()))
L=len(track)
turns=[300,642,1514,1740,2070,2134,2529,2725,2754,2785,2834,2892,3298,3526,3752,4114,4306,4547,4702,5018]
stations={-1:[135,267,383,601,678,845,1164,1400,1481,1740,1906,2096,2453,2623,2968,3247,3494,3716,3888,4090,4390,4668,4790,5042,5352,5524,5741,5924],
           1:[568,758,914,1093,1230,1372,1577,1692,1838,2002,2550,3033,3394,3607,3806,4026,4193,4482,4622,5126,5304,5620,5702]}
rng=np.random.default_rng(11377)
rows={}
stations_placed=[]
for segment in range(24):
    end=(segment+1)*L//24
    for j in range(segment*L//24,end,12):
        b=min(end,j+12)
        mid=(j+b)/2
        tight=j<530 or min(abs(t-j) for t in turns)<39
        pieces=3 if tight and 210<=mid<=5440 else 1
        for r in (-1,1):
            if r==1 and (mid<260 or 2660<mid<2910):continue
            for h in range(pieces):
                a=j+(b-j)*h/pieces
                z=j+(b-j)*(h+1)/pieces
                openings=[(point-a+.1,.60,1.26,2.12,1) for point in stations[r] if a<=point<z]
                lanes,posts=layout(SimpleNamespace(a=[0,z-a+.2]),openings)
                row=[]
                for low,high,cut,brow,pad in lanes:
                    x,y=low-.1,high-.1
                    if cut:stations_placed.append([round(a+(x+y)/2,3),r])
                    row.append([round(x,4),round(y,4),cut,brow,round(rng.uniform(.012,.043),3),round(rng.uniform(.89,1.),3)])
                key=f'{r}:{round(a*100)}'
                assert key not in rows and abs(sum(u[1]-u[0] for u in row)-(z-a))<.001
                rows[key]=row
assert len(stations_placed)>40
out={'bays':rows,'posts':stations_placed}
(base/'fence.json').write_text(json.dumps(out,separators=(',',':')))
print(len(rows),'sections,',sum(len(x) for x in rows.values()),'mesh spans,',len(stations_placed),'windows')
