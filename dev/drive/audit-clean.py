"""Compare the complete lap results with 1.78.0. Use --save to collect fresh runs."""
from pathlib import Path
import sys
import json
import gzip
import shutil

archive = Path("docs/data/drive/58a")
source = Path("artifacts/drive/58a")
save = "--save" in sys.argv
folder = source if save else archive
prior = json.load(gzip.open(archive.parent / "57c/field.json.gz"))
routes = ["gp", "north", "south", "down", "up"]
if save:
  solo = [row for route in routes
          for row in json.load(gzip.open(source / "solo" / (route + ".json.gz")))]
else:
  solo = json.load(gzip.open(archive / "solo.json.gz"))
baseline = {(r["id"], r["car"]): r for r in prior["solo"]}
assert len(solo) == len(baseline) == 90
for r in solo:
  key = (r["id"], r["car"])
  assert all(r[k] == v for k, v in baseline.pop(key).items()), key
  assert r["clean"] == 1 and r["firstFault"] is None and r["failedAt"] == -1, key
contacts, events, slow = [json.loads((folder / f"{kind}.json").read_text())
                          for kind in ["contacts", "events", "slow"]]
assert contacts["seed"] == events["seed"] == slow["seed"] == 71
assert slow["max"] < 40 and slow["seconds"] > 450 and slow["clean"] == 1
assert slow["assists"] == dict(response=90, countersteer=100, stability=100)
expected = {"curb": (None, -1), "wall": ("wall", 281), "fixture": ("fixture", 281),
            "lamp": ("fixture", 281), "cone": ("cone", 281), "rear-ai": ("vehicle", 31),
            "rear-player": ("vehicle", 32), "barrier": ("wall", 241),
            "soft": (None, -1), "firm": ("wall", 305)}
limits = dict(vehicle=140, wall=220, fixture=220, cone=15)
for r in contacts["rows"]:
  kind = r["kind"]
  assert expected.pop(kind) == (r["fault"], r["failed"]), kind
  assert r["awards"] == int(kind in ["curb", "soft"])
  if kind == "soft":
    assert 0 < r["peak"]["wall"] < 220
  if r["fault"]:
    assert r["peak"][r["fault"]] >= r["first"][r["fault"]] >= limits[r["fault"]]
assert not expected
assert len(events["rows"]) == 10
assert {(r["id"], r["leader"]) for r in events["rows"]} == {
  (route, leader) for route in routes for leader in [0, 1]}
for r in events["rows"]:
  assert r["clean"] == 1 and r["finish"] > r["time"] * 120 > 0
  assert r["winner"] == (-1 if r["id"] in ["down", "up"] else 1-r["leader"])
race = events["result"]
assert race["rank"] == 6 and race["laps"] == len(race["finishes"]) == 5
assert all(f["reason"] is None and f["seconds"] > 0 for f in race["finishes"])
if save:
  archive.mkdir(exist_ok=True, parents=True)
  (archive / "solo.json.gz").write_bytes(gzip.compress(json.dumps(solo).encode(),mtime=0))
  for name in ["contacts", "events", "slow"]:
    shutil.copyfile(source / f"{name}.json", archive / f"{name}.json")
print(len(solo), "solo", sum(r["ticks"] for r in solo), "ticks, 10 contacts, slow GP, 10 battles, 5 laps")
