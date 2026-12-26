"""Build the Baku worklet's drive.bin and drive.json from OpenF1 session 11377.

    python scripts/baku_drive.py --raw-dir .cache
    python scripts/baku_drive.py --packed  # approximate, from shipped 5 Hz telemetry

Shift timing, slip estimation and binary format adapted with permission from
osadavc/vegas-gp-2026-replay, data/scripts/audio/drive.py at 7da92b44.
The 70 ms shift correction is the original calibration, not a Baku measurement.
The wheel channel encodes RPM / gear ratio, including clutch slip at low speed.
"""

import argparse
import json
import math
import os
from datetime import datetime
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "public/data"
OUTPUT = ROOT / "public/audio"
FS = 50
HZ = 10
SHIFT_LEAD = 0.07
FIELDS = ("speed", "rpm", "n_gear", "throttle", "brake")


def read_raw(path, race, driver):
    start = datetime.fromisoformat(race["t0"])
    samples = []
    for row in json.loads(path.read_bytes()):
        if (
            row["session_key"] != race["session"]
            or row["meeting_key"] != race["meeting"]
            or row["driver_number"] != driver["n"]
        ):
            raise ValueError(f"{path}: unexpected session or driver")
        t = (datetime.fromisoformat(row["date"]) - start).total_seconds()
        if -1 <= t <= driver["end"] + 2:
            samples.append([t, *(row[k] for k in FIELDS)])
    a = np.asarray(samples, dtype=float)
    if not len(a):
        raise ValueError(f"{path}: missing race telemetry")
    # Keep the first timestamp in each duplicate group, as in scripts/race.py.
    return a[np.unique(a[:, 0], return_index=True)[1]]


def read_packed(blob, race, driver):
    n = driver["size"]
    channels = [np.arange(n) / race["hz"]]
    offset = driver["offset"] + 6 * n  # skip distance (f32) and lateral offset (i16)
    for dtype in ("<u2", "<u2", "u1", "u1", "u1"):
        ch = np.frombuffer(blob, dtype=dtype, count=n, offset=offset)
        channels.append(ch)
        offset += ch.nbytes
    return np.column_stack(channels)


def ratios(rpm, speed, gear):
    """Estimate a separate gearbox per car, excluding shift samples."""
    stable = (rpm > 5000) & (speed > np.where(gear < 3, 60, 90))
    stable[1:] &= gear[:-1] == gear[1:]
    stable[:-1] &= gear[:-1] == gear[1:]
    ratio = np.empty(9)
    for k in range(1, 9):
        mask = stable & (gear == k)
        if mask.sum() <= 30:
            raise ValueError(f"Insufficient steady samples in gear {k}")
        ratio[k] = np.median(rpm[mask] / speed[mask])
    ratio[0] = ratio[1]
    if not np.all(np.diff(ratio[1:]) < 0):
        raise ValueError("Inconsistent gear ratios")
    return ratio


def shift_events(t, rpm, speed, gear, brake, ratio, grid, road):
    # Reconcile stale readings using RPM. Require braking before inferring a
    # non-adjacent downshift. Hold the previous ratio in neutral at a pit stop.
    error = np.abs(rpm[:, None] / np.maximum(speed[:, None] * ratio[1:], 1) - 1)
    match = error.argmin(axis=1) + 1
    best = error.min(axis=1)
    close = (best < 0.035) & (np.abs(match - gear) <= 1)
    stale = (brake > 50) & (speed > 100) & (match < gear - 1) & (best < 0.078)
    gear = np.where((close | stale) & (speed > 60) & (gear > 0), match, gear)
    for j in np.flatnonzero(gear == 0):
        gear[j] = gear[j - 1] if j else 1
    for j in range(1, len(gear) - 1):
        if gear[j - 1] == gear[j + 1] != gear[j]:
            gear[j] = gear[j - 1]
    if gear[0] != 1:
        raise ValueError("Drive stream must start in first gear")

    # The longest holes in the Baku feed are about 1.4 s. Interpolate all
    # intervening gear changes to keep the audio and binary-search seeks in sync.
    events = []
    for i in np.flatnonzero(np.diff(gear)):
        before, after = int(gear[i]), int(gear[i + 1])
        count = abs(after - before)
        step = 1 if after > before else -1
        for j in range(count):
            when = t[i] + (t[i + 1] - t[i]) * (j + 0.5) / count
            if count == 1:
                e0 = abs(rpm[i] / (speed[i] * ratio[before] + 1) - 1)
                e1 = abs(rpm[i + 1] / (speed[i + 1] * ratio[after] + 1) - 1)
                if e1 > 0.05 and e0 < 0.04:
                    when = t[i + 1] - 0.02
                elif e0 > 0.05 and e1 < 0.04:
                    when = t[i] + 0.02
            when -= SHIFT_LEAD
            a = before + j * step
            b = a + step
            # Short up/down reversals generally indicate a stale gear sample.
            if events and events[-1][1] == b and when - events[-1][0] < 0.4:
                prev = events.pop()[0]
                gear[(t >= prev - 0.3) & (t <= when + 0.3) & (gear == a)] = b
            else:
                events.append((when, a, b))

    # Move late events back to a plausible road speed within the manoeuvre.
    times, source, dest = map(np.asarray, zip(*events))
    for j, tc in enumerate(times):
        up = dest[j] > source[j]
        step = 1 if up else -1
        target = 12500 if up else 9200
        k = ratio[source[j]]
        if (np.interp(tc, grid, road) * k - target) * step > 0:
            start = max(tc - 0.85, times[j - 1] + 0.14 if j else 0)
            lo, hi = np.searchsorted(grid, [start, tc])
            valid = np.flatnonzero((road[lo:hi] * k - target) * step <= 0)
            if valid.size:
                times[j] = grid[lo + valid[-1]]
        if j:
            times[j] = max(times[j], times[j - 1] + 0.105)
    return gear, times.round(2), dest


def build(a, driver, grid):
    valid = np.isfinite(a[:, :4]).all(axis=1)
    valid &= (a[:, 3] >= 0) & (a[:, 3] <= 8) & (a[:, 2] < 14500)
    valid &= np.r_[True, np.diff(a[:, 0]) > 0.01]
    t, speed, rpm, gear, throttle, brake = a[valid].T
    gear = gear.astype(int)
    if t[0] > 0.25 or t[-1] < driver["end"] - 0.5 or np.diff(t).max() > 2.5:
        raise ValueError(f"Missing telemetry for car {driver['n']}")
    # OpenF1 pedal value 104 is missing, including while stationary.
    for pedal in (throttle, brake):
        good = (pedal >= 0) & (pedal <= 100)
        pedal[~good] = np.interp(t[~good], t[good], pedal[good])

    ratio = ratios(rpm, speed, gear)
    road = np.interp(grid, t, speed)
    gear, times, dest = shift_events(t, rpm, speed, gear, brake, ratio, grid, road)
    stop = driver["end"] + (0 if driver["dnf"] else 1.6)
    keep = times <= min(stop, grid[-1])
    times, dest = times[keep], dest[keep]
    active = np.r_[1, dest][times.searchsorted(grid, side="right")]

    # Follow measured RPM when the clutch is slipping, e.g. on launch or in
    # the pit box. Else reconstruct with a smoothly varying wheel slip.
    slip = rpm / np.maximum(speed * ratio[gear], 1)
    ok = (speed > 40) & (np.abs(slip - 1) < 0.06)
    locked = road * ratio[active] * np.interp(grid, t[ok], slip[ok])
    blend = np.minimum(np.interp(grid, t, ok.astype(float)) * 1.5, 1) * (road > 55)
    revs = np.interp(grid, t, rpm) * (1 - blend) + locked * blend

    # Bridge shifts with road speed so that an interpolated RPM halfway
    # through a gear change cannot cause a spurious pitch dip or spike.
    i = times.searchsorted(grid)
    distance = np.minimum(
        abs(grid - times[np.maximum(i - 1, 0)]),
        abs(grid - times[np.minimum(i, len(times) - 1)]),
    )
    mix = np.clip((0.26 - distance) / 0.16, 0, 1) * np.clip((road - 55) / 30, 0, 1)
    mix *= np.clip((13800 - locked) / 1050, 0, 1)
    revs = np.clip(revs * (1 - mix) + locked * mix, 0, 14000)

    # Worklet reconstructs RPM with these exact rounded ratios at shift time.
    ratio = ratio.round(2)
    pick = slice(None, None, FS // HZ)
    clock = grid[pick]
    wheel = (revs[pick] / ratio[active[pick]] * 100).round().astype("<u2")
    pedals = [np.interp(clock, t, p).round().astype("u1") for p in (throttle, brake)]
    for ch in (wheel, *pedals):
        ch[clock > stop + 0.1] = 0
    if (
        times[0] <= 0
        or np.any(np.diff(times) <= 0)
        or np.any(abs(np.diff(np.r_[1, dest])) != 1)
    ):
        raise ValueError(f"Inconsistent events for car {driver['n']}")
    changes = [v for pair in zip(times.tolist(), dest.tolist()) for v in pair]
    return (wheel, *pedals), {"ratio": ratio.tolist(), "changes": changes}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group()
    source.add_argument(
        "--raw-dir", type=Path, default=Path(os.getenv("F1_CACHE", ROOT / ".cache"))
    )
    source.add_argument("--packed", action="store_true")
    parser.add_argument("--check", action="store_true", help="Compare without writing")
    args = parser.parse_args()

    race = json.loads((DATA / "race.json").read_bytes())
    drivers = {d["n"]: d for d in race["drivers"]}
    if (race["session"], race["meeting"], len(drivers)) != (11377, 1295, 22):
        raise ValueError("Expected the full Baku 2026 race")
    count = math.ceil(race["duration"] * HZ) + 1
    grid = np.arange((count - 1) * (FS // HZ) + 1) / FS
    cars = sorted(drivers)
    parts = [bytearray() for _ in range(3)]
    per_car = {}
    blob = (DATA / "telemetry.bin").read_bytes() if args.packed else None
    for number in cars:
        d = drivers[number]
        if args.packed:
            a = read_packed(blob, race, d)
        else:
            path = args.raw_dir / f"car_data_{number}.json"
            if not path.is_file():
                parser.error(
                    f"{path} missing. Supply the race.py cache or use --packed."
                )
            a = read_raw(path, race, d)
        channels, per_car[number] = build(a, d, grid)
        for part, channel in zip(parts, channels):
            part.extend(channel.tobytes())
        print(
            f"#{number:2} {d['code']}: {len(per_car[number]['changes']) // 2:4} shifts"
        )
    payload = b"".join(parts)  # all wheels, all throttles, all brakes
    if len(payload) != 4 * count * len(cars):
        raise ValueError("Wrong drive payload size")
    info = {
        "hz": HZ,
        "tStart": 0,
        "count": count,
        "cars": cars,
        "order": ["wheel:u16*0.01", "throttle:u8", "brake:u8"],
        "perCar": per_car,
    }
    meta = json.dumps(info, separators=(",", ":"), allow_nan=False).encode()
    for name, data in [("drive.bin", payload), ("drive.json", meta)]:
        path = OUTPUT / name
        if args.check:
            if path.read_bytes() != data:
                raise ValueError(f"Rebuilt {name} differs from existing file")
        else:
            OUTPUT.mkdir(exist_ok=True)
            path.write_bytes(data)
        print(f"{name}: {len(data):,} bytes, {count} samples per car, {grid[-1]} s")


if __name__ == "__main__":
    main()
