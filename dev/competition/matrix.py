"""Run whole competitions in isolated single-threaded Node processes."""
import os
import sys
import subprocess
from concurrent.futures import ThreadPoolExecutor
from itertools import product
from pathlib import Path

CARS = "ff_compact ff_exec fr_coupe fr_grand awd_hatch awd_rally rr_targa rr_classic gt2 gt3 idr one evo".split()
SPORTS = "gc8 evo6 r32 ae86 nsx".split()
TRACKS = ["gp", "north", "south"]
SEEDS = ["26001", "26002", "26003"]


def run(case):
  name = "-".join(case)
  path = directory / (name + ".log")
  args = ["node", "--import", "tsx", "dev/competition/" + runner + ".ts", *case]
  if five:
    args.append("--five")
  if validation:
    args.append("--validation")
  if trial:
    args.append("--trial")
  with path.open("w") as log:
    result = subprocess.run(args, stdout=log, stderr=log)
  print(name, "failed" if result.returncode else "OK", flush=True)
  return result.returncode


if __name__ == "__main__":
  validation = "--validation" in sys.argv
  trial = "--trial" in sys.argv
  directory = Path(os.environ["REDLINE_VIEWS_DIR"])
  directory.mkdir(parents=True, exist_ok=True)
  five = "--five" in sys.argv
  runner = "battles" if "--battle" in sys.argv else "races" if "--race" in sys.argv or five else "pair"
  seeds = ["71"] if trial else SEEDS
  if "--limits" in sys.argv:
    runner = "limits"
    cases = list(product(CARS, TRACKS))
  elif "--grid" in sys.argv:
    runner = "grids"
    sizes = next((s.split("=")[1].split(",") for s in sys.argv if s.startswith("--size=")), ["2", "4"])
    cases = [(track, size, level, str(71 + i) if trial else seed, str(i))
             for track, size, level, (i, seed) in product(
               TRACKS, sizes, ["Rookie", "Club", "Pro", "Expert"], enumerate(SEEDS))]
  elif "--solo" in sys.argv:
    runner = "solo"
    cases = list(product(["ff_compact", "idr"] if validation else CARS + SPORTS, TRACKS))
  elif five:
    cases = list(product(["idr", "one", "evo"], TRACKS, ["71"]))
  elif runner == "battles":
    cases = list(product(TRACKS, "0123", "01", seeds))
  else:
    cases = list(product(CARS, TRACKS, seeds))
  with ThreadPoolExecutor(int(os.getenv("JOBS", "8"))) as pool:
    failed = sum(bool(status) for status in pool.map(run, cases))
  print("cases", len(cases), "failed", failed)
  sys.exit(bool(failed))
