"""Rebuild the Baku roster from a pinned car checkout. Use npm run assets for the models."""
import argparse
import json
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("upstream", type=Path, help="local checkout containing public/models/cars")
parser.add_argument("--check", action="store_true", help="compare without writing the roster")
args = parser.parse_args()
revision = json.loads((root / "scripts/assets.lock.json").read_text())["revision"]
head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=args.upstream, text=True).strip()
if head != revision:
    raise RuntimeError("Check car contracts against the pinned release first")

people = {}
for path in sorted((args.upstream / "public/models/cars").glob("*.json")):
    if path.stem in ("index", "demo"):
        continue
    data = json.loads(path.read_text())
    for number, person in data["drivers"].items():
        if number == "51":
            continue  # The second Haas driver in Baku was Ocon.
        people[number] = {
            **person, "team": data["team"], "rf": data["tyreRadiusFront"],
            "rr": data["tyreRadiusRear"], "length": data["length"],
        }
people["31"] = {**people["87"], "tcam": "black", "helmet": "", "numberPatch": True}
race = json.loads((root / "public/data/race.json").read_text())
if {str(d["n"]) for d in race["drivers"]} != set(people) or len({p["team"] for p in people.values()}) != 11:
    raise ValueError("Roster does not match Baku session 11377")
target = root / "public/models/cars/teams.json"
roster = json.dumps(people, indent=2)
if args.check:
    if target.read_text() != roster:
        raise ValueError("Roster differs from the committed version")
else:
    target.write_text(roster)
print("Verified", len(people), "drivers across 11 teams")
