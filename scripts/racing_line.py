"""Geometric racing line estimate; no video-level wheel position or measured steering.
Input d already includes grid, separation, and pit-lane paths. All units in metres.
"""
import numpy as np
from scipy.ndimage import gaussian_filter1d, maximum_filter1d

# Signed apex projections from peaks in the 10 m smoothed signed curvature.
# Positive means the inside is to the left. Width parameters are geometric scales,
# not race evidence. Linked bends superpose and take less of the available road.
# s, direction, core width, outside setup width, aiming amplitude, normal apex km/h
CORNERS = (
    (305, 1, 34, 133, 3.55, 119),
    (635, 1, 24, 100, 3.65, 104),
    (1513, 1, 24, 113, 3.58, 103),
    (1738, -1, 24, 96, 3.05, 93),
    (2080, 1, 23, 91, 2.40, 105),
    (2132, -1, 22, 76, 2.00, 92),
    (2529, -1, 19, 75, 2.30, 79),
    (2731, 1, 22, 64, 1.08, 125),
    (2843, -1, 17, 61, 1.20, 98),
    (2886, 1, 19, 60, 1.40, 108),
    (3289, 1, 48, 119, 2.20, 266),
    (3504, 1, 66, 125, 1.30, 268),
    (3746, 1, 24, 103, 3.00, 93),
    (4104, 1, 32, 127, 3.15, 123),
    (4325, -1, 63, 119, 1.35, 249),
    (4538, 1, 54, 110, 1.68, 287),
    (4692, -1, 55, 112, 1.26, 290),
    (5030, -1, 80, 145, 1.02, 321),
)

def racing_line(dist, side, speed, throttle, brake, widths, hz, sc, nearby):
    """Add to one car's measured progress. Hold clear of lane changes and SC."""
    t = np.arange(len(dist))/hz
    skip = (np.abs(side) >= .005) | (t < 4) | nearby
    for start, end in sc:
        skip |= (t >= start) & (t <= end)
    # Preserve existing clearance exactly until well beyond each constrained sample.
    protected = maximum_filter1d(skip, 2 * round(2 * hz) + 1)
    strength = gaussian_filter1d((~protected).astype(float), 0.45 * hz, mode='nearest')
    d = np.zeros_like(t)
    L = len(widths)
    for s, sign, radius, approach, amp, ref in CORNERS:
        # Laps nearest this apex. Use each car's local speed trough and controls
        # to produce a bounded estimate of apex timing and width, never pass side.
        lap = np.rint((dist-s)/L).astype(int)
        x = dist - (s+L*lap)
        ids = np.flatnonzero(np.abs(x)<min(38,radius*1.25))
        if not len(ids):continue
        weight = np.exp(-((x[ids]/radius)**2 + (speed[ids]-ref)/22))
        def mean(channel):
            return np.bincount(lap[ids],weights=weight*channel[ids],minlength=lap[-1]+1)/np.maximum(1e-8, denom)
        denom = np.bincount(lap[ids],weights=weight,minlength=lap[-1]+1)
        shift = np.clip(mean(x)*.52 + mean(brake)*.016 - mean(throttle)*.01,-4.2,4.2)
        scale = np.clip(mean(speed)/ref,.74,1.15)
        phase = x-shift[lap]
        sigma = radius*(.55+.45*scale[lap])
        # Outer edge at braking, inner apex, then open up under acceleration.
        d += sign*amp*scale[lap]*(1.88*np.exp(-.5*(phase/sigma)**2) - .88*np.exp(-.5*(x/approach)**2))
    d = gaussian_filter1d(d, .17*hz, mode='nearest')
    limit = np.interp(dist % L,np.arange(L),widths)-2.1
    return side + strength*np.clip(d,-limit,limit)


# On the two restarts the generic pack separation chooses the wrong
# relative side. These are constraints only on the already timed line.
# The videos establish the side and the incident, not metre-level offsets.
# FIA Decision 66: COL on GAS's left into T1, then overshoots. The collision
# itself is not simulated. F1 Piastri interview / aerial: PIA is left of
# HAD at brake lock, then goes wide while HAD rounds the left-hander.
def turn_one(n, t, d):
    from scipy.interpolate import PchipInterpolator
    for knots, targets in [
        ([4056.0, 4057.7, 4059.3, 4060.35, 4060.95, 4061.65, 4062.4], {
            43: [0, 2.2, 2.92, 2.49, 1.1, -1.49, 0],
            10: [0, .96, .64, .17, .19, 1.04, 0],
            1: [0, 1.7, 4.63, 4.77, 4.3, 3.34, 0],
        }),
        ([4617.4, 4619.5, 4621.0, 4622.2, 4622.8, 4623.45, 4624.3, 4625.2, 4627.8], {
            81: [0, .72, 1.15, 1.14, .47, -1.55, -4.1, -4.48, 0],
            6: [0, -1.56, -2.58, -2.79, -2.35, -.12, 2.12, .9, 0],
        })
    ]:
        if n not in targets:
            continue
        ids = np.flatnonzero((t >= knots[0]) & (t <= knots[-1]))
        x = t[ids]
        y = PchipInterpolator(knots, [d[ids[0]], *targets[n][1:-1], d[ids[-1]]])(x)
        weight = np.clip(np.minimum((x-knots[0])/(knots[1]-knots[0]),
                                    (knots[-1]-x)/(knots[-1]-knots[-2])), 0, 1)
        d[ids] += weight**2 * (3-2*weight) * (y-d[ids])



def apply(race, track, baseline):
    """Post-process a freshly built binary. Only the signed lateral channel changes."""
    result = bytearray(baseline)
    total = centered = 0
    # In F1's final-straight shot the gap graphic reads 19 m. The chasing
    # Red Bull has moved to the right of the Mercedes. Use their recorded
    # progress to sync that relative position. Offset and blend are estimates.
    def progress(n):
        d=next(item for item in race['drivers'] if item['n']==n)
        return np.frombuffer(baseline, dtype='<f4', count=d['size'], offset=d['offset'])
    # On an inside radius the same timing gap means less physical space.
    # Keep the verified baseline for every pair under 8 timing metres,
    # including nose-to-tail traffic outside the original passing threshold.
    paths = {d['n']: progress(d['n']) for d in race['drivers']}
    nearby = {n: np.zeros(len(s), dtype=bool) for n, s in paths.items()}
    length = len(track)
    for a, sa in paths.items():
        for b, sb in paths.items():
            if a <= b:
                continue
            count = min(len(sa), len(sb))
            gap = (sa[:count] - sb[:count] + length/2) % length - length/2
            close = np.abs(gap) < 8
            nearby[a][:count] |= close
            nearby[b][:count] |= close
    rus,ver = paths[63], paths[3]
    n=min(len(rus),len(ver))
    closing=np.flatnonzero((rus[:n] > 51*len(track)-400) & (rus[:n] < 51*len(track)))
    exit_index=closing[np.argmin(abs(rus[closing]-ver[closing]-19))]
    for row in race['drivers']:
        offset, size = row['offset'], row['size']
        def channel(dtype, base):
            return np.frombuffer(result, dtype=dtype, count=size, offset=offset+base*size)
        distance = channel('<f4', 0).astype(float)
        side = channel('<i2', 4)
        velocity = channel('<u2', 6).astype(float)
        throttle = channel('u1', 11).astype(float)
        brake = channel('u1', 12).astype(float)
        total += size
        centered += np.count_nonzero(side == 0)
        line = racing_line(distance, side / 100, velocity, throttle, brake,
                           track[:,3], race['hz'], race['sc'], nearby[row['n']])
        if row['n'] in (63,3):
            f = np.clip(1+(np.arange(size)-exit_index)/(2.1*race['hz']),0.,1.)
            line += (0.62 if row['n']==63 else -2.25)*f*f*(3-2*f)
        turn_one(row['n'], np.arange(size) / race['hz'], line)
        side[:] = np.rint(line*100).astype('<i2')
    if centered < .8*total:
        raise ValueError('Expected the original common-line telemetry from scripts/race.py, before lateral reconstruction.')
    return result


if __name__ == '__main__':
    import argparse
    import json
    from pathlib import Path
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('public/data/telemetry.bin'))
    parser.add_argument('--output', type=Path, default=Path('public/data/telemetry.bin'))
    args = parser.parse_args()
    data = args.source.parent
    race = json.loads((data/'race.json').read_text())
    track = np.array(json.loads((data/'track.json').read_text()))
    result = apply(race, track, args.source.read_bytes())
    args.output.write_bytes(result)
    print('Reconstructed cornering offsets for',len(race['drivers']),'cars.')
