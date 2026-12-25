"""Rebuild the Baku world line and compact race channels from public timing feeds."""

import datetime as dt
import json
import math
import os
import re
import subprocess
import time
from collections import defaultdict
from pathlib import Path

import fitz
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d as blur
from scipy.ndimage import median_filter
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(os.getenv("F1_CACHE", ROOT / ".cache"))
OUT = ROOT / "public/data"
CACHE.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)
L = 6003
HZ = 5
T0 = dt.datetime.fromisoformat("2026-09-26T11:03:51.070+00:00")
FEED = "https://api.openf1.org/v1/"
GRID = [
    63,
    16,
    81,
    6,
    1,
    44,
    10,
    3,
    43,
    87,
    30,
    23,
    31,
    55,
    41,
    12,
    5,
    27,
    77,
    11,
    14,
    18,
]


def elapsed(iso):
    return round((dt.datetime.fromisoformat(iso) - T0).total_seconds(), 3)


def download(name, url):
    path = CACHE / name
    if not path.exists():
        print("Fetching", name, flush=True)
        tmp = path.with_suffix(".part")
        subprocess.run(
            ["curl", "-fsSL", "--retry", "5", "--max-time", "180", url, "-o", str(tmp)],
            check=True,
        )
        tmp.replace(path)
        time.sleep(1.1)
    return path


def feed(name, n=None):
    key = name + (f"_{n}" if n else "")
    url = FEED + name + "?session_key=11377" + (f"&driver_number={n}" if n else "")
    rows = json.loads(download(key + ".json", url).read_bytes())
    assert rows and all(
        r["session_key"] == 11377 and r["meeting_key"] == 1295 for r in rows
    )
    return rows


def export(name, obj):
    (OUT / name).write_text(
        json.dumps(obj, separators=(",", ":"), allow_nan=False, ensure_ascii=False)
    )


def official():
    charts = {}
    for name in ["racehistorychart", "racelapchart"]:
        charts[name] = fitz.open(
            download(
                name + ".pdf",
                "https://www.fia.com/sites/default/files/"
                f"2026_15_aze_f1_r0_timing_{name}_v01.pdf",
            )
        )
    # Read columns by bounding box. A driver can be a lap down, so count
    # the driver's own crossings instead of trusting the leader's lap index.
    times = defaultdict(list)
    for page in charts["racehistorychart"]:
        rows = defaultdict(list)
        for x, y, _, _, s, *_ in page.get_text("words"):
            if 181 < y < 505:
                rows[int((x - 21) / 111), round(y)].append((x, s))
        for key, row in sorted(rows.items()):
            parts = [s for x, s in sorted(row)]
            if (
                parts
                and parts[0].isdigit()
                and re.fullmatch(r"\d+:\d\d\.\d{3}", parts[-1])
            ):
                m, s = parts[-1].split(":")
                times[int(parts[0])].append(int(m) * 60000 + round(float(s) * 1000))
    order = []
    for page in charts["racelapchart"]:
        rows = defaultdict(list)
        for x, y, _, _, s, *_ in page.get_text("words"):
            rows[round(y)].append((x, s))
        for _, row in sorted(rows.items()):
            words = [s for x, s in sorted(row)]
            if words[0] in ["GRID", "LAP"]:
                order.append(list(map(int, words[1 if words[0] == "GRID" else 2 :])))
    assert len(order) == 52 and order[0] == GRID
    return times, order


def samples(name, n, fields):
    data = [
        [elapsed(r["date"]), *[r[k] or 0 for k in fields]]
        for r in feed(name, n)
        if r["date"].startswith("2026-09-26T")
        and "11:03:48" <= r["date"][11:19] <= "12:43:10"
    ]
    data = np.array(data)
    return data[np.unique(data[:, 0], return_index=True)[1]]


def location(n):
    data = samples("location", n, ["x", "y", "z"])
    data[:, 1:] /= 10
    return data[(data[:, 1:] != 0).any(1)]


def track():
    # Use crossing-to-crossing samples from a clean lap as a seed. Project
    # many more laps onto it, then robustly refit the geometry at 1 m spacing.
    a = location(63)
    line = np.array([103.0, -60.7, -24.5])
    seed = a[(a[:, 0] > 219) & (a[:, 0] < 333), 1:]
    along = (seed[:, :2] - line[:2]) @ np.array([0.923, 0.385])
    lo = np.where(along[:30] > 0)[0][0]
    hi = np.where(along[-30:] < 0)[0][-1] + len(seed) - 30
    seed = np.vstack([line, seed[lo : hi + 1], line])

    def resample(p):
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p[:, :2], axis=0), axis=1))]
        mask = np.r_[True, np.diff(s) > 0.005]
        return CubicSpline(s[mask], p[mask], bc_type="periodic")(
            np.arange(L) * s[-1] / L
        )

    curve = resample(seed)
    obs = a[(a[:, 0] > 110) & (a[:, 0] < 3200), 1:]
    for _ in range(3):
        err, ix = cKDTree(curve[:, :2]).query(obs[:, :2])
        keep = err < 4
        ix = ix[keep]
        delta = obs[keep] - curve[ix]
        w = blur(np.bincount(ix, minlength=L).astype(float), 3, mode="wrap")
        for axis in range(3):
            d = np.bincount(ix, delta[:, axis], minlength=L)
            curve[:, axis] += blur(d, 3, mode="wrap") / np.maximum(0.01, w)
        curve = resample(np.vstack([curve, curve[0]]))
    curve = blur(curve, 2.5, mode="wrap", axis=0)
    curve[:, 2] = blur(curve[:, 2], 10, mode="wrap") - line[2]
    # Positive offset points left. Three uses X east, -Z north, Y up.
    tan = np.roll(curve[:, :2], -1, axis=0) - np.roll(curve[:, :2], 1, axis=0)
    tan /= np.linalg.norm(tan, axis=1)[:, None]
    return curve, tan, cKDTree(curve[:, :2])


def project(data, layout):
    curve, tan, tree = layout
    xy = data[:, 1:3]
    _, ix = tree.query(xy)
    delta = xy - curve[ix, :2]
    s = ix + (delta * tan[ix]).sum(axis=1)
    d = tan[ix, 0] * delta[:, 1] - tan[ix, 1] * delta[:, 0]
    return s, d


# Track half widths, estimated from the circuit plan and photography.
WIDTHS = [
    (0, 7.8),
    (200, 7.8),
    (300, 7),
    (620, 6.6),
    (750, 7.3),
    (1480, 7.2),
    (1650, 6),
    (2060, 6),
    # Both directions of Neftchilar share one corridor and median.
    (2110, 5.85),
    (2155, 4.42),
    (2230, 4.38),
    (2410, 4.54),
    (2460, 4.04),
    (2495, 4.04),
    (2535, 5.73),
    (2650, 5.9),
    (2710, 3.8),
    (2760, 3.8),
    (2890, 4.6),
    (3000, 5.8),
    (3360, 6.5),
    (3550, 6.2),
    (3710, 5.6),
    (3800, 6.4),
    (4100, 6),
    (4370, 7),
    (4652, 6.52),
    (4710, 4.04),
    (4755, 4.04),
    (4799, 4.54),
    (4979, 4.38),
    (5054, 4.42),
    (5110, 7.63),
    (5700, 7.8),
    (6003, 7.8),
]


def ramp(a, b, x):
    f = np.clip((x - a) / (b - a), 0, 1)
    return f * f * (3 - 2 * f)


def motion(n, layout, clock, driver):
    a = location(n)
    raw, _ = project(a, layout)
    u = np.unwrap(raw, period=L)
    u -= round(u[0] / L) * L
    car = samples("car_data", n, ["speed", "rpm", "n_gear", "throttle", "brake"])
    end = car[car[:, 1] > 4][-1, 0] if driver["dnf"] else driver["cross"][-1]
    driver["end"] = end
    # Timing is authoritative. Smooth loop resets and distribute spatial
    # residuals over the approach/departure, never blending different laps.
    t = np.r_[0, driver["cross"]]
    goal = np.arange(len(t)) * L
    goal[0] = 90 - GRID.index(n) * 8
    # Reject transient pit telemetry glitches against integrated wheel speed.
    # Russell's second SC entry includes a 238 m jump and a reverse jump.
    v = np.interp(clock, car[:, 0], car[:, 1]) / 3.6
    travel = np.r_[0, np.cumsum((v[1:] + v[:-1]) / (2 * HZ))]
    raw_delta = np.interp(clock, a[:, 0], u) - travel
    trend = median_filter(raw_delta, size=49, mode="nearest")
    clean = np.abs(raw_delta - trend) < 13
    clean_delta = np.interp(clock, clock[clean], raw_delta[clean])
    # Limit map-correction velocity independently of the car's own speed.
    delta = blur(clean_delta, 4.2, mode="nearest")
    slope = clock * 5
    lower = np.minimum.accumulate(delta - slope) + slope
    upper = np.maximum.accumulate(delta + slope) - slope
    dist = travel + (lower + upper) * 0.5
    dist = blur(dist, 0.85, mode="nearest")
    for _ in range(3):
        offsets = goal - np.interp(t, clock, dist)
        for stamp, error in zip(t, offsets):
            i = abs(clock - stamp) < 8
            dist[i] += error * ramp(8, 0, abs(clock[i] - stamp))
        dist = np.maximum.accumulate(dist)
    assert np.max(abs(np.interp(t, clock, dist) - goal)) < 0.45, (
        n,
        np.round(np.interp(t, clock, dist) - goal, 1),
    )
    tele = np.array([np.interp(clock, car[:, 0], ch) for ch in car[:, 1:].T])
    tele[2] = car[
        np.clip(np.searchsorted(car[:, 0], clock, side="right") - 1, 0, len(car) - 1), 3
    ]
    for k in (3, 4):
        good = car[:, k + 1] <= 100
        tele[k] = np.interp(clock, car[good, 0], car[good, k + 1])
    tele[3:] = np.clip(tele[3:], 0, 100)
    # OpenF1 pit time denotes pit exit. Include retirements that entered
    # the lane but never passed the pit exit loop.
    pit = np.zeros_like(clock)
    for lap in [x["lap"] for x in driver["pits"]] + ({43: [36], 14: [20]}.get(n, [])):
        x = dist - lap * L
        lane = ramp(-235, -105, x) * ramp(535, 365, x)
        offset = 12.45 - 3.0 * np.exp(-(((x - 302) / 22) ** 2))
        # Ease into a box only when stationarity is measured.
        held = (abs(x - 135) < 134) & (tele[0] < 8) & (clock < end)
        if held.any():
            box = float(np.median(x[held]))
            for entry in driver["pits"]:
                if entry["lap"] == lap:
                    entry["box"] = round(box, 2)
                    entry["change"] = round(float(np.median(clock[held])), 3)
            dx = x - box
            offset += 3.15 * ramp(16, 3, abs(dx))
        pit += offset * lane
    return dist, pit, tele


def separate(S, P, active, w):
    """Reconstruct lateral clearance only. Never change longitudinal order."""
    grid = np.array([(-3.1 if GRID.index(n) % 2 == 0 else 3.1) for n in GRID])[:, None]
    d = grid * ramp(6, 0.5, np.arange(S.shape[1]) / HZ) + P
    # Keep the same passing side through each entire proximity window.
    pairs = []
    for a in range(len(S)):
        for b in range(a):
            diff = (S[a] - S[b] + L / 2) % L - L / 2
            near = (abs(diff) < 9) & active[a] & active[b] & (abs(P[a] - P[b]) < 2.7)
            ids = np.where(near)[0]
            if not len(ids):
                continue
            groups = np.split(ids, np.where(np.diff(ids) > HZ * 2)[0] + 1)
            for group in groups:
                i, j = group[0], group[-1] + 1
                if abs(diff[group]).min() > 6:
                    continue
                # Behind on entry takes the free side. Use a 1.2 s approach.
                left = max(0, i - 6)
                right = min(S.shape[1], j + 6)
                k = np.arange(left, right)
                sign = np.sign(d[a, left] - d[b, left]) or (1 if diff[i] < 0 else -1)
                # When two neighbouring boxes are busy, preserve the car
                # at the stand. The car exiting takes the fast lane.
                mid = group[np.argmin(abs(diff[group]))]
                if P[a, mid] > 9 and P[b, mid] > 9 and abs(P[a, mid] - P[b, mid]) > 0.8:
                    sign = np.sign(P[a, mid] - P[b, mid])
                need = 2.43 * ramp(left - 1, i, k) * ramp(right, j - 1, k)
                if i == 0:
                    need[: min(6, len(k))] = 2.43
                pairs.append((a, b, k, sign, need))
                shift = np.maximum(0, need - sign * (d[a, k] - d[b, k])) * 0.5 * sign
                d[a, k] += shift
                d[b, k] -= shift
    d = blur(d, 1.75, axis=1, mode="nearest")
    bound = w[np.rint(S).astype(int) % L] - 1.38
    lo, hi = np.where(P > 7, 9.0, -bound), np.where(P > 7, 16.3, bound)
    # Don't pull crossing vehicles through pit walls.
    lo, hi = np.minimum(lo, P), np.maximum(hi, P)
    for _ in range(6):
        for a, b, k, sign, need in pairs:
            shift = np.maximum(0, need - sign * (d[a, k] - d[b, k])) * 0.5 * sign
            d[a, k] += shift
            d[b, k] -= shift
        d = np.clip(d, lo, hi)
    # Re-evaluate multi-car packs after resolving pair constraints. Order
    # each pair once at its closest approach so it cannot swap sides.
    hard = []
    for a, b, k, sign, _ in pairs:
        gap = abs((S[a, k] - S[b, k] + L / 2) % L - L / 2)
        close = k[gap < 5.8]
        if len(close):
            diff = np.mean(d[a, close] - d[b, close])
            hard.append((a, b, close, np.sign(diff) if abs(diff) > 0.15 else sign))
    for _ in range(12):
        for a, b, k, sign in hard:
            dx = np.maximum(0, 2.30 - sign * (d[a, k] - d[b, k])) * 0.5 * sign
            d[a, k] += dx
            d[b, k] -= dx
        d = np.clip(d, lo, hi)
        d = blur(d, 0.66, axis=1, mode="nearest")
    return d


def main():
    times, order = official()
    assert feed("sessions")[0]["circuit_key"] == 144
    results = feed("session_result")
    assert [(r["driver_number"], r["duration"]) for r in results[:3]] == [
        (63, 5882.143),
        (3, 5882.339),
        (6, 5892.847),
    ]
    page = download(
        "result.html",
        "https://www.formula1.com/en/results/2026/races/1295/azerbaijan/race-result",
    )
    text = re.sub(r"\s+", " ", re.sub("<[^>]*>", " ", page.read_text()))
    assert all(
        s in text
        for s in [
            "1:38:02.143",
            "+0.196s",
            "+10.704s",
            "Bortoleto received a 10-second",
        ]
    )
    meta = {r["driver_number"]: r for r in feed("drivers")}
    sources = {
        key: feed(key)
        for key in [
            "laps",
            "position",
            "pit",
            "stints",
            "race_control",
            "intervals",
            "weather",
            "overtakes",
        ]
    }
    assert len(meta) == len(results) == 22
    for lap in range(1, 52):
        rank = sorted((sum(v[:lap]), n) for n, v in times.items() if len(v) >= lap)
        assert [n for _, n in rank] == order[lap], lap
    layout = track()
    widths = np.interp(np.arange(L), *zip(*WIDTHS))
    # Resampled from our own line, not an imported track mesh.
    trackdata = np.column_stack([layout[0], widths]).round(3)
    export("track.json", trackdata.tolist())
    duration = max(sum(v) for v in times.values()) / 1000
    clock = np.arange(math.ceil(duration * HZ) + 2) / HZ
    drivers, channels = [], []
    for n in GRID:
        src = meta[n]
        result = next(r for r in results if r["driver_number"] == n)

        def rows(key):
            return [r for r in sources[key] if r["driver_number"] == n]

        cross = (np.cumsum(times[n]) / 1000).tolist()
        assert len(cross) == result["number_of_laps"]
        penalty = 10 if n in [5, 43] else 0
        if not result["dnf"]:
            assert abs(result["duration"] - cross[-1] - penalty) < 0.001
        laps = rows("laps")[: len(cross)]
        assert len(laps) == len(cross)
        assert all(r["lap_number"] == i + 1 for i, r in enumerate(laps))
        driver = dict(
            n=n,
            code=src["name_acronym"],
            name=src["first_name"] + " " + src["last_name"],
            team=src["team_name"],
            color="#" + src["team_colour"],
            grid=GRID.index(n) + 1,
            cross=cross,
            rank=result["position"],
            points=result["points"],
            dnf=result["dnf"],
            gap=result["gap_to_leader"],
            penalty=penalty,
            sectors=[
                [r.get("duration_sector_" + str(i)) for i in (1, 2, 3)] for r in laps
            ],
            stints=[
                [r["lap_start"], r["lap_end"], r["compound"], r["tyre_age_at_start"]]
                for r in rows("stints")
            ],
            pits=[
                dict(
                    lap=r["lap_number"],
                    exit=elapsed(r["date"]),
                    duration=r["lane_duration"],
                    stop=r["stop_duration"],
                )
                for r in rows("pit")
            ],
            position=[
                [elapsed(r["date"]), r["position"]]
                for r in rows("position")
                if elapsed(r["date"]) >= 0
            ],
            gaps=[
                [elapsed(r["date"]), r["gap_to_leader"], r["interval"]]
                for r in rows("intervals")
                if 0 <= elapsed(r["date"]) <= duration
            ],
        )
        channels.append(motion(n, layout, clock, driver))
        drivers.append(driver)
        print(src["name_acronym"], len(cross), driver["end"], flush=True)
    S, P, tele = map(np.array, zip(*channels))
    active = clock[None, :] <= np.array([d["end"] for d in drivers])[:, None]
    D = separate(S, P, active, widths)
    # 13 bytes per frame, channel-major, little endian; trim retired drivers.
    with open(OUT / "telemetry.bin", "wb") as f:
        for i, d in enumerate(drivers):
            size = math.ceil((d["end"] + 1) * HZ / 4) * 4 + 4
            size = min(size, len(clock))
            d["offset"] = f.tell()
            d["size"] = size
            for values, dtype in zip(
                [S[i], D[i] * 100, *tele[i]],
                ["<f4", "<i2", "<u2", "<u2", "u1", "u1", "u1"],
            ):
                np.asarray(
                    (values if dtype == "<f4" else np.round(values))[:size], dtype=dtype
                ).tofile(f)
            if f.tell() % 4:
                f.write(bytes(4 - f.tell() % 4))
    flags = [
        [elapsed(r["date"]), r["message"]]
        for r in sources["race_control"]
        if elapsed(r["date"]) >= 0
        and (r["category"] != "Flag" or r.get("scope") == "Track")
    ]
    sc = list(
        zip(
            [t for t, m in flags if m == "SAFETY CAR DEPLOYED"],
            [
                elapsed(r["date"])
                for r in sources["race_control"]
                if r.get("scope") == "Track" and r.get("flag") == "CLEAR"
            ],
        )
    )
    assert (
        len(sc) == 2 and sum(p["lap"] == 36 for d in drivers for p in d["pits"]) == 16
    )
    export(
        "race.json",
        dict(
            session=11377,
            meeting=1295,
            circuit=144,
            t0=T0.isoformat(),
            length=L,
            hz=HZ,
            duration=duration,
            drivers=drivers,
            order=order,
            flags=flags,
            sc=sc,
            weather=[
                [
                    elapsed(r["date"]),
                    r["air_temperature"],
                    r["track_temperature"],
                    r["wind_speed"],
                    r["rainfall"],
                ]
                for r in sources["weather"]
            ],
            overtakes=[
                [
                    elapsed(r["date"]),
                    r["overtaking_driver_number"],
                    r["overtaken_driver_number"],
                    r["position"],
                ]
                for r in sources["overtakes"]
                if elapsed(r["date"]) >= 0
            ],
        ),
    )


if __name__ == "__main__":
    main()
