"""Write clock-specific deep links for the hosted replay without copying any audio."""

import json
from pathlib import Path
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://jalanrajah.github.io/Formula-2026Baku/"
race = json.loads((ROOT / "public/data/race.json").read_text())
drivers = {d["n"]: d for d in race["drivers"]}
clips = json.loads((ROOT / "src/radio-data.json").read_text())["clips"]


def stamp(t):
    minutes, millis = divmod(round(t * 1000), 60000)
    h, m = divmod(minutes, 60)
    s, ms = divmod(millis, 1000)
    return f"{h}:{m:02}:{s:02}.{ms:03}"


def jump(n, t, mode):
    params = urlencode(dict(driver=n, camera=mode, t=t))
    return f"[{stamp(t)}]({SITE}?{params})"


lines = [
    "# 巴库正赛无线电时间索引",
    "",
    "点击比赛时间打开在线回放，在画面中点播放。所有时间均以发车为零点，显示计算值至毫秒。录音文件本身仅标记到秒，首句时间按人声区间估算，直接点击首句时间可跳过片头的引擎声。播放到有说话声时才显示无线电图层。电视列依据公开消息发布时间重建，实际播出时刻可能不同。空白表示该条未选入转播频道。退赛后只提供转播或单听入口。",
    "",
    "| 车手 | 主题 | 巴库当地录音时间 | 驾驶舱 | 首句约在（驾驶舱） | 转播精选 |",
    "| --- | --- | --- | --- | --- | --- |",
]
for c in sorted(clips, key=lambda x: x["recorded"]):
    if not 0 <= c["at"] < race["duration"]:
        continue
    d, start = drivers[c["n"]], c["recorded"]
    direct = jump(d["n"], start, "cockpit") if start < d["end"] else "已退赛"
    voice = c["speech"][0][0]
    first = jump(d["n"], round(start + voice, 3), "cockpit") if start < d["end"] else "—"
    tv = jump(d["n"] if c["at"] < d["end"] else race["order"][0][0], c["at"], "tv") if c["coverage"] else ""
    lines.append(f"| {d['code']} #{d['n']} | {c['title']} | {c['clock']} | {direct} | {first} | {tv} |")
assert len(lines) == 29
(ROOT / "docs/RADIO-TIMES.md").write_text("\n".join(lines) + "\n")
