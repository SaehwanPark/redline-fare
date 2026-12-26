"""Optional helper to download raw Philadelphia OSM road/landmark features via Overpass API.

Not invoked automatically during builds; run manually when refreshing raw source data:
    uv run python fetch_overpass.py --out philly_overpass_raw.json
"""

from __future__ import annotations

import argparse
import json
import urllib.parse
import urllib.request

# Philadelphia compressed target bounding box (30th St -> Old City, South St -> Boathouse Row)
BBOX = (39.941, -75.188, 39.969, -75.143)  # (south, west, north, east)
OVERPASS_URL = "https://overpass-api.de/api/interpreter"


def build_query(bbox: tuple[float, float, float, float]) -> str:
  south, west, north, east = bbox
  return f"""
[out:json][timeout:60];
(
  way["highway"~"motorway|trunk|primary|secondary|tertiary|residential|motorway_link|trunk_link"]({south},{west},{north},{east});
  way["waterway"="riverbank"]({south},{west},{north},{east});
  way["leisure"="park"]({south},{west},{north},{east});
  node["name"~"City Hall|Museum of Art|Boathouse Row|30th Street|Friendship Gate|Independence Hall"]({south},{west},{north},{east});
);
out geom;
""".strip()


def main() -> None:
  parser = argparse.ArgumentParser()
  parser.add_argument("--out", default="philly_overpass_raw.json")
  args = parser.parse_args()

  query = build_query(BBOX)
  data = urllib.parse.urlencode({"data": query}).encode("utf-8")
  req = urllib.request.Request(
    OVERPASS_URL,
    data=data,
    headers={"User-Agent": "DriveLetsDriveOsmPipeline/0.1 (MIT; educational game project)"},
  )
  with urllib.request.urlopen(req, timeout=90) as resp:
    payload = json.loads(resp.read().decode("utf-8"))

  with open(args.out, "w", encoding="utf-8") as fh:
    json.dump(payload, fh, indent=2, sort_keys=True)
  print(f"Saved {len(payload.get('elements', []))} Overpass elements to {args.out}")


if __name__ == "__main__":
  main()
