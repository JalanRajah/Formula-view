"""Measure lateral information carried by the cached OpenF1 race position samples.
Run from the project root using the same F1_CACHE as scripts/race.py.
"""
import json
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

from race import location, project

data = Path('public/data')
race = json.loads((data / 'race.json').read_text())
track = np.array(json.loads((data / 'track.json').read_text()))
tan = np.roll(track[:, :2], -1, axis=0) - np.roll(track[:, :2], 1, axis=0)
tan /= np.linalg.norm(tan, axis=1)[:, None]
layout = (track, tan, cKDTree(track[:, :2]))

samples = []
for driver in race['drivers']:
    n = driver['n']
    obs = location(n)
    obs = obs[(obs[:, 0] >= 0) & (obs[:, 0] <= driver['end'])]
    times = obs[:, 0]
    _, lateral = project(obs, layout)
    normal = times > 10
    for pit in driver['pits']:
        normal &= (times <= pit['exit'] - pit['duration'] - 15) | (times >= pit['exit'] + 20)
    # Alonso and Colapinto retired in the pit lane.
    if n in (14, 43):
        normal &= times < driver['end'] - 60
    samples.append(np.column_stack([times, np.abs(lateral), normal]))

t, d, normal = np.concatenate(samples).T
print('Active race positions:', len(t))
for label, subset in [('Start', t < 10), ('Outside start and pit windows', normal == 1)]:
    x = d[subset]
    print(label, len(x), 'absolute offsets (m), median / 95th / 99th / max:',
          np.round(np.percentile(x, [50, 95, 99, 100]), 4))
