"""Offline acceptance checks on the shipped channels, independent of the fetch cache."""

import json
from itertools import combinations
from pathlib import Path

import numpy as np

P = Path(__file__).resolve().parents[1] / "public"
r = json.loads((P / "data/race.json").read_text())
D = r["drivers"]
track = np.array(json.loads((P / "data/track.json").read_text()))
data = (P / "data/telemetry.bin").read_bytes()
assert len(D) == 22 and len(track) == 6003 and len(r["order"]) == 52
# Opposing legs occupy the same avenue between the old town and promenade.
# Avoid placing the inner barrier of either carriageway inside the other.
a, b = track[2100:2600], track[4500:5400]
median = (
    np.linalg.norm(a[:, None, :2] - b[None, :, :2], axis=2)
    - a[:, 3, None]
    - b[None, :, 3]
)
print("Minimum separation of opposing carriageways", round(float(median.min()), 3), "m")
assert median.min() > 0.25
assert sum(d["dnf"] for d in D) == 7
assert sum(p["lap"] == 36 for d in D for p in d["pits"]) == 16
assert len(r["sc"]) == 2
assert [d["n"] for d in sorted(D, key=lambda x: x["rank"] or 99)[:3]] == [63, 3, 6]
assert [next(d["gap"] for d in D if d["rank"] == i) for i in [1, 2, 3]] == [
    0,
    0.196,
    10.704,
]
assert D[0]["end"] == 5882.143 and next(d["rank"] for d in D if d["n"] == 5) == 15
for k in range(51):
    assert r["order"][k + 1] == [
        n for _, n in sorted((d["cross"][k], d["n"]) for d in D if len(d["cross"]) > k)
    ]
for name in ["formula", "field", "boulevard", "course"]:
    assert (P / "models" / f"{name}.glb").read_bytes()[:4] == b"glTF"
frames = []
residual = []
for d in D:
    n = d["size"]
    o = d["offset"]
    values = []
    for typ in ["<f4", "<i2", "<u2", "<u2", "u1", "u1", "u1"]:
        v = np.frombuffer(data, dtype=typ, offset=o, count=n).astype(float)
        o += n * np.dtype(typ).itemsize
        values.append(v)
    s, side, speed, rpm, gear, gas, brake = values
    side = side / 100
    assert max(gas) <= 100 and max(brake) <= 100 and max(gear) <= 8
    assert np.isfinite(s).all() and np.isfinite(side).all()
    t = np.arange(n) / r["hz"]
    v = np.diff(s) * r["hz"]
    err = np.abs(np.interp(d["cross"], t, s) - np.arange(1, len(d["cross"]) + 1) * 6003)
    residual.extend(err)
    k = np.argmax(v)
    print(
        "%s  %2d laps  max %.1f m/s @ %.1f  lateral max %.2f m/s"
        % (d["code"], len(err), v[k], t[k], max(abs(np.diff(side)) * 5))
    )
    assert min(v) >= -0.001 and max(v) < 125
    j = np.round(s).astype(int) % 6003
    pit = (j < 536) | (j > 5750)
    assert np.all(np.abs(side[~pit]) < track[j[~pit], 3] - 1.0)
    frames.append((s, side))
overlap = []
near = 0
for i, j in combinations(range(len(D)), 2):
    end = int(min(D[i]["end"], D[j]["end"]) * 5) + 1
    dx = abs((frames[i][0][:end] - frames[j][0][:end] + 3001.5) % 6003 - 3001.5)
    dy = abs(frames[i][1][:end] - frames[j][1][:end])
    near += int(np.sum(dx < 4.8))
    for k in np.where((dx < 4.8) & (dy < 1.92))[0]:
        overlap.append(
            (
                D[i]["code"],
                D[j]["code"],
                round(k / 5, 1),
                round(float(dx[k]), 1),
                round(float(dy[k]), 1),
            )
        )
print(len(residual), "crossings / max residual %.3f m" % max(residual))
print(
    "5 Hz clearance check", len(overlap), "potential conflicts of", near, overlap[:10]
)
assert max(residual) < 0.05
assert not overlap


# Check between samples with the same Catmull-Rom polynomial used by Trace.
# Distances here are Frenet coordinates, not a 3-D surface collision proof.
def at(series, t, loop=False):
    i = t.astype(int)
    f = t - i

    def get(offset):
        return (
            series[(i + offset) % len(series)]
            if loop
            else series[np.clip(i + offset, 0, len(series) - 1)]
        )

    a, b, c, d = [get(j) for j in [-1, 0, 1, 2]]
    return b + 0.5 * f * (
        c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))
    )


high = []
margins = []
for d, (s, side) in zip(D, frames):
    times = np.arange(int(d["end"] * 25) + 1) / 5
    x = at(s, times)
    y = at(side, times)
    high.append((x, y))
    k = (x + 1000) % 6003 - 1000
    half = at(track[:, 3], x % 6003, True)
    left = np.where(
        (k < -253) | (k > 530),
        half,
        np.interp(k, [-253, -130, 380, 530], [7.8, 18, 18, 7]),
    )
    wall = np.minimum(left - y, half + y)
    wall = np.where((k > -113) & (k < 395), np.minimum(abs(y - half), wall), wall)
    margins.append(float(wall.min()))
    assert wall.min() > 1.0, (d["code"], wall.min(), k[wall.argmin()])
    for p in d["pits"]:
        # A drive-through has a crossing on the pit side of the timing line.
        t = d["cross"][p["lap"] - 1]
        assert y[round(t * 25)] > 9
        if "change" in p:
            assert y[round(p["change"] * 25)] > 14
for i, j in combinations(range(22), 2):
    n = min(len(high[i][0]), len(high[j][0]))
    a, b = high[i]
    c, d = high[j]
    dx = abs((a[:n] - c[:n] + 3001.5) % 6003 - 3001.5)
    dy = abs(b[:n] - d[:n])
    assert not np.any((dx < 4.8) & (dy < 1.92)), (i, j)
print(
    "25 Hz interpolation and pit checks passed. Smallest centre-to-boundary distance",
    round(min(margins), 3),
    "m",
)
