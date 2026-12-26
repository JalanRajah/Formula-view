"""Cross-check the compact tape and enrich the analysis drawer with official timing.
Run after race.py using the same F1_CACHE. --verify compares without writing.
"""

import argparse
import csv
import json
import re
from pathlib import Path
from collections import Counter

import fitz
from race import download, elapsed, export, feed, official, OUT, GRID

FIA = "https://www.fia.com/sites/default/files/2026_15_aze_f1_r0_timing_"
F1 = "https://www.formula1.com/en/results/2026/races/1295/azerbaijan/race-result"
AUDIO = "https://livetiming.formula1.com/static/2026/2026-09-26_Azerbaijan_Grand_Prix/2026-09-26_Race/TeamRadio/"


def blocks(name):
    f = download(name + ".pdf", FIA + name + "_v01.pdf")
    with fitz.open(f) as doc:
        for page in doc:
            for b in page.get_text("blocks"):
                yield b[4].strip().splitlines()


def lap_ms(m, s):
    return int(m) * 60000 + round(float(s) * 1000)


def official_pits():
    times = {}
    for row in blocks("racepitstopsummary"):
        if len(row) >= 8 and row[0].isdigit() and row[-5].isdigit():
            key = int(row[0]), int(row[-5])
            assert key not in times
            times[key] = float(row[-2])
    assert len(times) == 36, times
    return times


def fastest():
    times = {}
    for row in blocks("racefastestlaps"):
        match = re.match(r"^\d+\s+(\d+) .*? (\d+):(\d+\.\d{3}) (\d+) ", " ".join(row))
        if match:
            n, m, s, lap = match.groups()
            times[int(n)] = (int(lap), lap_ms(m, s))
    assert set(times) == set(GRID), times
    return times


def validate_results(drivers):
    text = re.sub(
        r"\s+", " ", re.sub("<[^>]*>", " ", download("result.html", F1).read_text())
    )
    assert "Bortoleto received a 10-second" in text
    records = {row["driver_number"]: row for row in feed("session_result")}
    assert set(records) == set(GRID)
    for d in drivers:
        row = records[d["n"]]
        assert row["number_of_laps"] == len(d["cross"])
        for key, field in [
            ("rank", "position"),
            ("dnf", "dnf"),
            ("points", "points"),
            ("gap", "gap_to_leader"),
        ]:
            assert d[key] == row[field], (d["n"], key)
        time = (
            "DNF"
            if d["dnf"]
            else ("1:38:02.143" if d["rank"] == 1 else f"+{d['gap']:.3f}s")
        )
        assert f" {d['rank'] or 'NC'} {d['n']} " in text
        assert f" {d['code']} {d['team']} {len(d['cross'])} {time} " in text, d["name"]
        if not d["dnf"]:
            assert round(d["end"] + d["penalty"], 3) == row["duration"]


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--csv", type=Path)
    cli.add_argument("--verify", action="store_true")
    opts = cli.parse_args()
    tape = json.loads((OUT / "race.json").read_bytes())
    original = json.loads((OUT / "race.json").read_bytes())
    session = feed("sessions")[0]
    assert (
        session["session_key"],
        session["meeting_key"],
        session["circuit_key"],
        session["session_name"],
    ) == (11377, 1295, 144, "Race")
    assert (tape["session"], tape["meeting"], tape["circuit"]) == (11377, 1295, 144)
    times, order = official()
    assert order == tape["order"] and all(o[0] == 63 for o in order)
    assert len(tape["drivers"]) == 22
    validate_results(tape["drivers"])
    best = fastest()
    lanes = official_pits()
    open_pits = {(p["driver_number"], p["lap_number"]): p for p in feed("pit")}
    assert open_pits.keys() == lanes.keys()
    laps = {(r["driver_number"], r["lap_number"]): r for r in feed("laps")}
    totals = Counter()
    control = [
        (elapsed(r["date"]), r) for r in feed("race_control") if elapsed(r["date"]) >= 0
    ]
    tape["messages"] = [[t, r["lap_number"], r["message"]] for t, r in control]
    tape["radio"] = []
    for row in feed("team_radio"):
        t = elapsed(row["date"])
        if t < 0:
            continue
        name = row["recording_url"].removeprefix(AUDIO)
        assert re.fullmatch(r"[A-Z]{3}_\d+_\d{8}_\d{6}\.mp3", name), name
        tape["radio"].append([t, row["driver_number"], name])
    export_rows = []
    for d in tape["drivers"]:
        n = d["n"]
        d["best"] = best[n][0]
        assert times[n][d["best"] - 1] == best[n][1]
        d["deleted"] = []
        d["traps"] = []
        d["mini"] = []
        for _, r in control:
            m = re.search(r"CAR (\d+) .*?DELETED .*? LAP (\d+)", r["message"])
            if m and int(m[1]) == n and int(m[2]) <= len(times[n]):
                d["deleted"].append(int(m[2]))
        for pit in d["pits"]:
            key = (n, pit["lap"])
            raw = open_pits[key]
            assert pit["stop"] == raw["stop_duration"] and pit["exit"] == elapsed(
                raw["date"]
            )
            totals["pit_records"] += 1
            totals["FIA_precision"] += raw["lane_duration"] != lanes[key]
            pit["duration"] = lanes[key]
        assert d["best"] not in d["deleted"]
        for i, ms in enumerate(times[n]):
            k = i + 1
            row = laps[n, k]
            assert round(1000 * d["cross"][i]) == sum(times[n][:k])
            assert d["sectors"][i] == [
                row["duration_sector_" + str(j)] for j in [1, 2, 3]
            ]
            if i > 0:
                assert round(row["lap_duration"] * 1000) == ms, (
                    n,
                    k,
                    row["lap_duration"],
                    ms,
                )
                if all(d["sectors"][i]):
                    assert round(sum(d["sectors"][i]) * 1000) == ms
            totals["laps"] += 1
            totals["missing_sectors"] += d["sectors"][i].count(None)
            d["traps"].append(row["st_speed"])
            # Preserve OpenF1 status codes in a compact index. 0 is unavailable.
            d["mini"].append(
                [
                    "".join(
                        {2048: "1", 2049: "2", 2051: "3", 2064: "4"}.get(x, "0")
                        for x in (row["segments_sector_" + str(j)] or [])
                    )
                    for j in [1, 2, 3]
                ]
            )
            pos = order[k].index(n) + 1
            gap = sum(times[n][:k]) - sum(times[order[k][0]][:k])
            export_rows.append(
                [
                    k,
                    pos,
                    n,
                    d["code"],
                    f"{ms / 1000:.3f}",
                    f"{d['cross'][i]:.3f}",
                    f"{gap / 1000:.3f}",
                    *["" if v is None else f"{v:.3f}" for v in d["sectors"][i]],
                    row["st_speed"],
                    int(k in d["deleted"]),
                    int(k == d["best"]),
                    lanes.get((n, k), ""),
                ]
            )
    assert totals["laps"] == 976 and totals["pit_records"] == 36
    print(
        dict(totals),
        "radio",
        len(tape["radio"]),
        "control",
        len(tape["messages"]),
        "completed lap entries",
        len(export_rows),
    )
    if opts.csv:
        with opts.csv.open("w", encoding="utf-8-sig", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(
                [
                    "圈",
                    "圈末排名",
                    "车号",
                    "车手",
                    "FIA圈时_秒",
                    "累计过线_秒",
                    "同圈距第一_秒",
                    "OpenF1原始S1_秒",
                    "S2_秒",
                    "S3_秒",
                    "测速点_kmh",
                    "删除圈速",
                    "个人最快圈",
                    "所在圈维修区通行_秒",
                ]
            )
            writer.writerows(sorted(export_rows))
    if opts.verify:
        assert tape == original, "Rebuild the analysis feed"
    else:
        export("race.json", tape)


if __name__ == "__main__":
    main()
