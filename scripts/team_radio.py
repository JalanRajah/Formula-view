"""Reconcile the 11377 radio feed with the replay clock. No recordings are written."""
import argparse
import array
import datetime as dt
import json
import math
import re
import subprocess
import sys
import urllib.request
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parents[1]
URL = "https://api.openf1.org/v1/team_radio?session_key=11377"
SOURCE = "https://livetiming.formula1.com/static/2026/2026-09-26_Azerbaijan_Grand_Prix/2026-09-26_Race/TeamRadio/"
BAKU = dt.timezone(dt.timedelta(hours=4))
OUT = ROOT / "src/radio-data.json"
# Only include clips that can be matched against contemporaneous live commentary.
COVERAGE = json.loads(Path(__file__).with_name("radio-broadcast.json").read_text())


def local_time(file):
    return dt.datetime.strptime(file.split("_", 2)[2], "%Y%m%d_%H%M%S.mp3").replace(tzinfo=BAKU)



def fetch(address):
    with urllib.request.urlopen(address, timeout=40) as response:
        return response.read()


def notes():
    result = {}
    for entry in Path(__file__).with_name("radio-notes.txt").read_text().split("@")[1:]:
        top, *lines = entry.strip().splitlines()
        file, topic, windows = top.split("|")
        speech = [[float(x) for x in span.split("-")] for span in windows.split()]
        assert file not in result
        cues = []
        for line in lines:
            offset, role, zh, en = line.split("|")
            assert role in "DPR" and zh and en
            cues.append([float(offset), role, zh, en])
        result[file] = (topic, cues, speech)
    return result


def envelope(audio):
    pcm = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", "pipe:0", "-threads", "1", "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1"],
        input=audio,
    )
    samples = array.array("h", pcm)
    if sys.byteorder == "big":
        samples.byteswap()
    # Keep only 64 normalised RMS levels for a seek bar.
    n = len(samples)
    assert 0 < n < 8000 * 60
    values = []
    for i in range(64):
        block = samples[i*n//64:(i+1)*n//64]
        values.append(math.sqrt(sum(v*v for v in block) / len(block)))
    # Reduce the near-constant engine floor while preserving the shape of speech.
    ordered = sorted(values)
    floor, peak = ordered[3] * .85, ordered[-2]
    bars = [max(7, min(100, round(100 * (v - floor) / max(1, peak - floor)))) for v in values]
    # The on-air graphic scrolls the actual 25 Hz envelope, independent of
    # frame rate. Six-bit amplitudes contain neither PCM nor playable audio.
    levels = []
    for offset in range(0, n, 320):
        block = samples[offset:offset+320]
        levels.append(math.sqrt(sum(v*v for v in block) / len(block)))
    low, high = sorted(levels)[len(levels)//10], sorted(levels)[-3]
    pulse = "".join(chr(48+min(63, round(63 * (max(0, v-low)/max(1, high-low))**.72))) for v in levels)
    return round(n / 8000, 3), bars, pulse


def check(data, race, labels):
    clips = data["clips"]
    assert race["session"] == 11377 and race["meeting"] == 1295 and data["source"] == SOURCE
    assert len(clips) == len(labels) == len({c["file"] for c in clips}) == 31
    assert [[c["at"], c["n"], c["file"]] for c in clips if c["at"] >= 0] == race["radio"]
    drivers = {d["n"]: d["code"] for d in race["drivers"]}
    counts = [0, 0, 0]
    assert set(COVERAGE) <= labels.keys() and len(COVERAGE) == 14
    previous_end = -math.inf
    channel_ends = {}
    for c in clips:
        name, t, n = c["file"], c["at"], c["n"]
        assert re.fullmatch(rf'{drivers[n]}_{n}_20260926_\d{{6}}\.mp3', name)
        assert (c["title"], c["cues"], c["speech"]) == labels[name]
        assert len(c["wave"]) == 64 and min(c["wave"]) > 0 and max(c["wave"]) <= 100
        assert t >= previous_end, "overlapping clips need arbitration"
        previous_end = t + c["length"]
        offsets = [q[0] for q in c["cues"]]
        assert offsets == sorted(set(offsets)) and 0 <= offsets[0] <= offsets[-1] < c["length"]
        assert len(c["pulse"]) == math.ceil(c["length"] * 25)
        assert all(48 <= ord(a) <= 111 for a in c["pulse"])
        speech = c["speech"]
        assert bool(speech) == (name != "HAD_6_20260926_141221.mp3")
        end = 0
        for start, stop in speech:
            assert end <= start < stop <= c["length"], name
            end = stop
        if speech:
            assert speech[0][0] == offsets[0], name
            assert all(any(a <= offset < b for a, b in speech) for offset in offsets), name
        counts[0 if t < 0 else 1 if t < race["duration"] else 2] += 1
        local = local_time(name)
        assert c["recorded"] == round((local - dt.datetime.fromisoformat(race["t0"])).total_seconds(), 3)
        assert c["recorded"] >= channel_ends.get(n, -math.inf)
        channel_ends[n] = c["recorded"] + c["length"]
        assert c["coverage"] == COVERAGE.get(name)
        if c["coverage"]:
            assert c["coverage"].startswith(("https://www.motorsport.com/f1/live-text/", "https://www.theguardian.com/sport/live/"))
            assert 0 <= t < race["duration"] and "#" in c["coverage"]

        assert c["clock"] == local.strftime("%H:%M:%S")
        assert 0 <= t - (local - dt.datetime.fromisoformat(race["t0"])).total_seconds() < 60
    assert counts == [4, 23, 4]
    print("Radio verified ·", len(COVERAGE), "live reports matched ·", counts, "before / during / after ·", len({c["n"] for c in clips}), "drivers ·",
          sum(len(c["cues"]) for c in clips), "bilingual cues")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--feed", type=Path, help="Optional previously downloaded OpenF1 JSON")
    parser.add_argument("--audio", type=Path, help="Optional existing directory of original clips")
    parser.add_argument("--check", action="store_true", help="Offline consistency check")
    args = parser.parse_args()
    race = json.loads((ROOT / "public/data/race.json").read_text())
    labels = notes()
    if args.check:
        check(json.loads(OUT.read_text()), race, labels)
        return
    feed = json.loads(args.feed.read_bytes() if args.feed else fetch(URL))
    start = dt.datetime.fromisoformat(race["t0"])

    def process(record):
        assert (record["session_key"], record["meeting_key"]) == (11377, 1295)
        url = record["recording_url"]
        file = url.removeprefix(SOURCE)
        assert url.startswith(SOURCE) and re.fullmatch(r"[A-Z]{3}_\d+_20260926_\d{6}\.mp3", file)
        topic, cues, speech = labels[file]
        local = local_time(file)
        clock = local.strftime("%H:%M:%S")
        recorded = round((local - start).total_seconds(), 3)
        length, wave, pulse = envelope((args.audio / file).read_bytes() if args.audio else fetch(url))
        at = round((dt.datetime.fromisoformat(record["date"]) - start).total_seconds(), 3)
        return dict(file=file, at=at, recorded=recorded, coverage=COVERAGE.get(file), clock=clock, n=record["driver_number"], length=length, wave=wave, pulse=pulse, title=topic, cues=cues, speech=speech)

    with ThreadPoolExecutor(max_workers=4) as pool:
        result = dict(source=SOURCE, clips=sorted(pool.map(process, feed), key=lambda c: c["at"]))
    check(result, race, labels)
    OUT.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
