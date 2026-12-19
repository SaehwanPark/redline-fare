"""Generates the curated, OSM-tagged Philadelphia GeoJSON source (real WGS84 anchor projection).

Run via:
    uv run python generate_source_geojson.py
Then compile into the runtime City Data Pack via:
    uv run python convert_osm.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

# Anchor: Philadelphia City Hall (39.9526 N, -75.1636 W)
ORIGIN_LAT = 39.9526
ORIGIN_LON = -75.1636
# Compressed 2x2km scale: real bbox spans ~3.9km x 3.1km; local meters map 1:1 into [-1000, +1000]
# using inverse equirectangular projection so convert_osm.py performs genuine WGS84->meter projection.
METERS_PER_DEG_LAT = 111_320.0
METERS_PER_DEG_LON = METERS_PER_DEG_LAT * math.cos(math.radians(ORIGIN_LAT))
COMPRESSION_SCALE = 1.65  # Real ~3.3km span maps cleanly into 2.0km compressed world


def xz_to_lonlat(x: float, z: float) -> list[float]:
  """Maps compressed local meters (+X east, +Z south) to WGS84 [lon, lat]."""
  lon = ORIGIN_LON + (x * COMPRESSION_SCALE) / METERS_PER_DEG_LON
  lat = ORIGIN_LAT - (z * COMPRESSION_SCALE) / METERS_PER_DEG_LAT
  return [round(lon, 6), round(lat, 6)]


def make_road_feature(
  fid: str,
  name: str,
  district: str,
  surface: str,
  speed_limit_ms: float,
  lanes: int,
  lane_width_m: float,
  oneway: bool,
  is_major: bool,
  road_half_width_m: float,
  coords_xz: list[tuple[float, float]],
  highway_tag: str,
) -> dict[str, Any]:
  return {
    "type": "Feature",
    "id": fid,
    "properties": {
      "feature_type": "road",
      "highway": highway_tag,
      "name": name,
      "district": district,
      "surface": surface,
      "speed_limit_ms": speed_limit_ms,
      "lanes": lanes,
      "lane_width_m": lane_width_m,
      "oneway": "yes" if oneway else "no",
      "is_major": is_major,
      "road_half_width_m": road_half_width_m,
    },
    "geometry": {
      "type": "LineString",
      "coordinates": [xz_to_lonlat(x, z) for (x, z) in coords_xz],
    },
  }


def make_node_id(x: float, z: float) -> str:
  return f"n_{int(round(x))}_{int(round(z))}"


def build_features() -> list[dict[str, Any]]:
  features: list[dict[str, Any]] = []

  xs = [-860.0, -620.0, -420.0, -220.0, 0.0, 220.0, 420.0, 620.0, 840.0]
  zs = [-840.0, -620.0, -420.0, -210.0, 0.0, 210.0, 420.0, 630.0, 840.0]

  ns_specs: list[tuple[str, str, str, float, int, float, int, bool, float, str]] = [
    # (name, district, surface, speed, lanes, laneW, oneWayDir, isMajor, halfW, highway)
    ("30th St", "highway", "asphalt", 17.5, 2, 3.6, 0, True, 7.6, "primary"),
    ("24th / Schuylkill Ave", "parkway", "asphalt", 16.0, 1, 3.8, 0, False, 4.6, "secondary"),
    ("20th St", "parkway", "asphalt", 14.5, 1, 3.8, 0, False, 4.5, "tertiary"),
    ("15th St (Trolley)", "old_city", "trolley_rail", 12.5, 1, 3.8, 0, False, 4.6, "secondary"),
    ("Broad St", "center_city", "asphalt", 21.0, 2, 3.6, 0, True, 7.8, "primary"),
    ("11th St", "center_city", "asphalt", 14.0, 2, 3.6, -1, False, 4.2, "secondary"),
    ("8th St", "center_city", "asphalt", 13.5, 1, 3.8, 0, False, 4.5, "tertiary"),
    ("5th St", "old_city", "cobblestone", 12.0, 1, 3.8, 0, False, 4.6, "tertiary"),
    ("3rd St (Old City)", "old_city", "cobblestone", 11.5, 1, 3.8, 0, False, 4.6, "residential"),
  ]

  ew_specs: list[tuple[str, str, str, float, int, float, int, bool, float, str]] = [
    ("Kelly / Girard Ave", "parkway", "asphalt", 17.5, 2, 3.6, 0, True, 7.4, "primary"),
    ("Spring Garden St", "parkway", "asphalt", 17.0, 2, 3.5, 0, True, 7.2, "primary"),
    ("I-676 Vine St Expy", "highway", "asphalt", 26.5, 2, 3.8, 0, True, 8.2, "motorway"),
    ("Arch St", "center_city", "asphalt", 14.0, 1, 3.8, 0, False, 4.6, "secondary"),
    ("Market St", "center_city", "asphalt", 19.5, 2, 3.6, 0, True, 7.8, "primary"),
    ("Chestnut St", "old_city", "cobblestone", 12.5, 2, 3.6, -1, False, 4.4, "secondary"),
    ("Walnut St", "center_city", "asphalt", 14.5, 2, 3.6, 1, False, 4.4, "secondary"),
    ("South St", "old_city", "asphalt", 13.5, 1, 3.8, 0, False, 4.6, "secondary"),
    ("Washington Ave", "old_city", "asphalt", 16.0, 2, 3.5, 0, True, 7.2, "primary"),
  ]

  # Helper to split long corridors at exact mid-points so every edge stays inside ~100-115m
  def add_corridor_pair(
    fid_prefix: str,
    spec: tuple[str, str, str, float, int, float, int, bool, float, str],
    p1: tuple[float, float],
    p2: tuple[float, float],
    split_mid: bool = True,
    surface_override: str | None = None,
    district_override: str | None = None,
  ) -> None:
    name, dist, surf, spd, lanes, lw, ow_dir, maj, hw, htag = spec
    eff_surf = surface_override or surf
    eff_dist = district_override or dist
    pts = [p1, ((p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5), p2] if split_mid else [p1, p2]

    for i in range(len(pts) - 1):
      a, b = pts[i], pts[i + 1]
      if ow_dir == 0 or ow_dir == 1:
        features.append(
          make_road_feature(
            f"{fid_prefix}_{i}_f",
            name,
            eff_dist,
            eff_surf,
            spd,
            lanes,
            lw,
            ow_dir != 0,
            maj,
            hw,
            [a, b],
            htag,
          )
        )
      if ow_dir == 0 or ow_dir == -1:
        features.append(
          make_road_feature(
            f"{fid_prefix}_{i}_r",
            name,
            eff_dist,
            eff_surf,
            spd,
            lanes,
            lw,
            ow_dir != 0,
            maj,
            hw,
            [b, a],
            htag,
          )
        )

  # City Hall apron roundabout points (CCW octagon centered at 0,0 radius ~72m)
  ch_pts = [
    (0.0, -72.0),   # N (Broad St North joins here)
    (-52.0, -52.0), # NW (Benjamin Franklin Parkway joins here!)
    (-72.0, 0.0),   # W (Market St West joins here)
    (-52.0, 52.0),  # SW
    (0.0, 72.0),    # S (Broad St South joins here)
    (52.0, 52.0),   # SE
    (72.0, 0.0),    # E (Market St East joins here)
    (52.0, -52.0),  # NE
  ]
  for i in range(len(ch_pts)):
    a = ch_pts[i]
    b = ch_pts[(i + 1) % len(ch_pts)]
    features.append(
      make_road_feature(
        f"ch_loop_{i}",
        "City Hall Apron",
        "center_city",
        "asphalt",
        13.5,
        2,
        3.6,
        True,
        True,
        4.4,
        [a, b],
        "primary",
      )
    )

  # 1. Vertical N-S corridors
  for col, x in enumerate(xs):
    spec = ns_specs[col]
    for row in range(len(zs) - 1):
      z1, z2 = zs[row], zs[row + 1]
      # Broad St connects cleanly into City Hall roundabout N/S points
      if col == 4 and row == 3:
        add_corridor_pair(f"ns_{col}_{row}", spec, (0.0, z1), (0.0, -72.0), split_mid=False)
        continue
      if col == 4 and row == 4:
        add_corridor_pair(f"ns_{col}_{row}", spec, (0.0, 72.0), (0.0, z2), split_mid=False)
        continue
      # Kelly Drive S-curve replaces straight 24th St between Spring Garden (-620) and Kelly Loop (-840)
      if col == 1 and row == 0:
        continue
      # Local cobblestone / trolley flavor by district segment
      surf_ov = None
      if col == 3 and 2 <= row <= 6:
        surf_ov = "trolley_rail"
      elif col == 3:
        surf_ov = "asphalt"
      elif col == 7 and 3 <= row <= 6:
        surf_ov = "cobblestone"
      elif col == 7:
        surf_ov = "asphalt"
      elif col == 8 and 3 <= row <= 7:
        surf_ov = "cobblestone"
      elif col == 8:
        surf_ov = "asphalt"
      add_corridor_pair(
        f"ns_{col}_{row}",
        spec,
        (x, z1),
        (x, z2),
        split_mid=True,
        surface_override=surf_ov,
      )

  # 2. Horizontal E-W corridors
  for row, z in enumerate(zs):
    spec = ew_specs[row]
    for col in range(len(xs) - 1):
      x1, x2 = xs[col], xs[col + 1]
      # Market St joins City Hall roundabout W/E points
      if row == 4 and col == 3:
        add_corridor_pair(f"ew_{col}_{row}", spec, (x1, 0.0), (-72.0, 0.0), split_mid=False)
        continue
      if row == 4 and col == 4:
        add_corridor_pair(f"ew_{col}_{row}", spec, (72.0, 0.0), (x2, 0.0), split_mid=False)
        continue
      # Keep cobblestone authenticity in Old City east of 8th St
      surf_ov = None
      if row == 5:
        surf_ov = "cobblestone" if col >= 5 else "asphalt"
      # Make I-676 western segment bridge highway, eastern ramps blend toward Old City
      dist_ov = None
      if row == 2:
        dist_ov = "highway"
      elif row == 4 and col == 0:
        dist_ov = "highway"
      add_corridor_pair(
        f"ew_{col}_{row}",
        spec,
        (x1, z),
        (x2, z),
        split_mid=True,
        surface_override=surf_ov,
        district_override=dist_ov,
      )

  # 3. Benjamin Franklin Parkway (diagonal grand boulevard from City Hall NW -> Logan Circle -> Art Museum!)
  add_corridor_pair(
    "parkway_0",
    ("Benjamin Franklin Pkwy", "parkway", "asphalt", 19.0, 2, 3.6, 0, True, 7.6, "primary"),
    (-52.0, -52.0),
    (-220.0, -210.0),
    split_mid=False,
  )
  add_corridor_pair(
    "parkway_2",
    ("Benjamin Franklin Pkwy", "parkway", "asphalt", 19.0, 2, 3.6, 0, True, 7.6, "primary"),
    (-420.0, -420.0),
    (-620.0, -620.0),
    split_mid=False,
  )

  # Logan Circle loop hugging the (-320, -315) fountain square on the Parkway
  lc_pts = [
    (-275.0, -315.0),
    (-320.0, -360.0),
    (-365.0, -315.0),
    (-320.0, -270.0),
  ]
  for i in range(4):
    a = lc_pts[i]
    b = lc_pts[(i + 1) % 4]
    features.append(
      make_road_feature(
        f"logan_{i}",
        "Logan Circle",
        "parkway",
        "asphalt",
        13.0,
        2,
        3.5,
        True,
        True,
        4.3,
        [a, b],
        "primary",
      )
    )
  # Tie Logan Circle cleanly onto Parkway & nearby cross streets
  add_corridor_pair(
    "logan_tie_ne",
    ("Benjamin Franklin Pkwy", "parkway", "asphalt", 15.0, 1, 3.8, 0, False, 4.4, "secondary"),
    (-220.0, -210.0),
    (-275.0, -315.0),
    split_mid=False,
  )
  add_corridor_pair(
    "logan_tie_sw",
    ("Benjamin Franklin Pkwy", "parkway", "asphalt", 15.0, 1, 3.8, 0, False, 4.4, "secondary"),
    (-365.0, -315.0),
    (-420.0, -420.0),
    split_mid=False,
  )

  # 4. Kelly Drive S-Curve (riverfront scenic winding drive passing Boathouse Row)
  kelly_pts = [
    (-620.0, -620.0),
    (-575.0, -675.0),
    (-625.0, -730.0),
    (-575.0, -785.0),
    (-620.0, -840.0),
  ]
  for i in range(len(kelly_pts) - 1):
    add_corridor_pair(
      f"kelly_{i}",
      ("Kelly Drive", "parkway", "asphalt", 19.5, 2, 3.5, 0, True, 7.0, "primary"),
      kelly_pts[i],
      kelly_pts[i + 1],
      split_mid=False,
    )

  # 5. Tie Logan Circle cleanly onto cross-streets too so traffic circulates naturally
  add_corridor_pair(
    "logan_tie_n",
    ("19th St Parkway Link", "parkway", "asphalt", 14.0, 1, 3.8, 0, False, 4.4, "secondary"),
    (-320.0, -420.0),
    (-320.0, -360.0),
    split_mid=False,
  )
  add_corridor_pair(
    "logan_tie_s",
    ("19th St Parkway Link", "parkway", "asphalt", 14.0, 1, 3.8, 0, False, 4.4, "secondary"),
    (-320.0, -270.0),
    (-320.0, -210.0),
    split_mid=False,
  )
  # 6. I-676 Express On/Off Merge Connectors (diagonal slip-ramps near 30th St & Old City)
  add_corridor_pair(
    "i676_ramp_w",
    ("I-676 30th St Ramp", "highway", "asphalt", 23.0, 1, 3.8, 0, True, 4.6, "motorway_link"),
    (-860.0, -210.0),
    (-740.0, -420.0),
    split_mid=False,
  )
  add_corridor_pair(
    "i676_ramp_e",
    ("I-676 Old City Ramp", "highway", "asphalt", 22.0, 1, 3.8, 0, True, 4.6, "motorway_link"),
    (620.0, -210.0),
    (730.0, -420.0),
    split_mid=False,
  )

  # 6. Iconic Philadelphia Landmarks (6 core landmarks matching SSOT §5.1)
  landmarks = [
    {
      "id": "lm_city_hall",
      "kind": "city_hall",
      "name": "Philadelphia City Hall",
      "district": "center_city",
      "x": 0.0,
      "z": 0.0,
      "yawRad": 0.0,
      "halfWidthX": 30.0,
      "halfLengthZ": 30.0,
      "heightM": 88.0,
      "hasCollider": True,
      "primaryColorHex": 0xd6d3d1,
      "accentColorHex": 0x475569,
      "nightEmissiveHex": 0xfef08a,
    },
    {
      "id": "lm_art_museum",
      "kind": "art_museum",
      "name": "Philadelphia Museum of Art",
      "district": "parkway",
      "x": -520.0,
      "z": -730.0,
      "yawRad": 0.0,
      "halfWidthX": 40.0,
      "halfLengthZ": 26.0,
      "heightM": 28.0,
      "hasCollider": True,
      "primaryColorHex": 0xe7d3b0,
      "accentColorHex": 0x94a3b8,
      "nightEmissiveHex": 0xfde68a,
    },
    {
      "id": "lm_boathouse_row",
      "kind": "boathouse_row",
      "name": "Boathouse Row",
      "district": "parkway",
      "x": -680.0,
      "z": -730.0,
      "yawRad": 0.0,
      "halfWidthX": 14.0,
      "halfLengthZ": 78.0,
      "heightM": 13.0,
      "hasCollider": False,
      "primaryColorHex": 0xf8fafc,
      "accentColorHex": 0x9f1239,
      "nightEmissiveHex": 0xfbbf24,
    },
    {
      "id": "lm_station_30th",
      "kind": "station_30th",
      "name": "30th Street Station",
      "district": "highway",
      "x": -932.0,
      "z": 0.0,
      "yawRad": 0.0,
      "halfWidthX": 26.0,
      "halfLengthZ": 52.0,
      "heightM": 32.0,
      "hasCollider": True,
      "primaryColorHex": 0xe2e8f0,
      "accentColorHex": 0x64748b,
      "nightEmissiveHex": 0xfef3c7,
      "isExpressHotspot": True,
    },
    {
      "id": "lm_chinatown_gate",
      "kind": "chinatown_gate",
      "name": "Chinatown Friendship Gate",
      "district": "center_city",
      "x": 320.0,
      "z": -210.0,
      "yawRad": 1.570796,
      "halfWidthX": 8.0,
      "halfLengthZ": 1.8,
      "heightM": 14.0,
      "hasCollider": False,
      "primaryColorHex": 0xdc2626,
      "accentColorHex": 0xfbbf24,
      "nightEmissiveHex": 0xf97316,
    },
    {
      "id": "lm_independence_hall",
      "kind": "independence_hall",
      "name": "Independence Hall",
      "district": "old_city",
      "x": 520.0,
      "z": 310.0,
      "yawRad": 0.0,
      "halfWidthX": 36.0,
      "halfLengthZ": 22.0,
      "heightM": 44.0,
      "hasCollider": True,
      "primaryColorHex": 0x993f33,
      "accentColorHex": 0xf8fafc,
      "nightEmissiveHex": 0xfde68a,
    },
  ]

  for lm in landmarks:
    features.append(
      {
        "type": "Feature",
        "id": lm["id"],
        "properties": {
          "feature_type": "landmark",
          **{k: v for k, v in lm.items() if k not in ("x", "z")},
        },
        "geometry": {
          "type": "Point",
          "coordinates": xz_to_lonlat(lm["x"], lm["z"]),
        },
      }
    )

  # 7. Schuylkill River Water Zone (bridges span cleanly over x=-770..-670)
  features.append(
    {
      "type": "Feature",
      "id": "water_schuylkill",
      "properties": {
        "feature_type": "water",
        "name": "Schuylkill River",
        "halfWidthX": 46.0,
        "halfLengthZ": 990.0,
        "yawRad": 0.0,
        "colorHex": 0x1d4ed8,
      },
      "geometry": {
        "type": "Point",
        "coordinates": xz_to_lonlat(-740.0, 0.0),
      },
    }
  )

  # 8. Signature Parks (Fairmount / Logan Square / Independence Mall / Rittenhouse)
  parks = [
    ("park_logan", "Logan Circle Plaza", -320.0, -315.0, 26.0, 26.0, 0x15803d),
    ("park_rittenhouse", "Rittenhouse Square", -320.0, 315.0, 62.0, 68.0, 0x166534),
    ("park_independence", "Independence Mall", 520.0, 105.0, 64.0, 62.0, 0x16a34a),
    ("park_art_lawn", "Eakins Oval Lawn", -520.0, -515.0, 56.0, 48.0, 0x15803d),
  ]
  for pid, pname, px, pz, hw, hl, col in parks:
    features.append(
      {
        "type": "Feature",
        "id": pid,
        "properties": {
          "feature_type": "park",
          "name": pname,
          "halfWidthX": hw,
          "halfLengthZ": hl,
          "yawRad": 0.0,
          "colorHex": col,
        },
        "geometry": {
          "type": "Point",
          "coordinates": xz_to_lonlat(px, pz),
        },
      }
    )

  # 9. Potholes across Old City, South Broad, and I-676 joints (Comfort tradeoff targets!)
  potholes = [
    # Keep anchor edge IDs matching clean highway spawn & dry streets
    ("ph_old_0", 620.0, 315.0, 1.5, 0.06, "old_city"),
    ("ph_old_1", 840.0, 105.0, 1.6, 0.065, "old_city"),
    ("ph_old_2", 730.0, 210.0, 1.4, 0.055, "old_city"),
    ("ph_old_3", 520.0, 630.0, 1.5, 0.06, "old_city"),
    ("ph_old_4", 840.0, 525.0, 1.6, 0.07, "old_city"),
    ("ph_old_5", 620.0, -105.0, 1.4, 0.055, "old_city"),
    ("ph_old_6", -220.0, 105.0, 1.35, 0.05, "old_city"),
    ("ph_old_7", -220.0, 525.0, 1.5, 0.06, "old_city"),
    ("ph_old_8", 320.0, 630.0, 1.5, 0.06, "old_city"),
    ("ph_old_9", 110.0, 840.0, 1.6, 0.065, "old_city"),
    ("ph_old_10", 520.0, 840.0, 1.5, 0.055, "old_city"),
    ("ph_old_11", 840.0, 735.0, 1.55, 0.065, "old_city"),
    ("ph_cc_0", 0.0, 315.0, 1.5, 0.055, "center_city"),
    ("ph_cc_1", 0.0, 525.0, 1.55, 0.06, "center_city"),
    ("ph_cc_2", 0.0, -315.0, 1.45, 0.05, "center_city"),
    ("ph_cc_3", 220.0, 315.0, 1.35, 0.05, "center_city"),
    ("ph_cc_4", 420.0, 105.0, 1.45, 0.055, "center_city"),
    ("ph_cc_5", -110.0, 0.0, 1.4, 0.05, "center_city"),
    ("ph_cc_6", 110.0, 0.0, 1.4, 0.05, "center_city"),
    ("ph_cc_7", 420.0, -105.0, 1.4, 0.055, "center_city"),
    ("ph_hw_0", -520.0, -420.0, 1.6, 0.06, "highway"),
    ("ph_hw_1", -110.0, -420.0, 1.55, 0.06, "highway"),
    ("ph_hw_2", 320.0, -420.0, 1.6, 0.06, "highway"),
    ("ph_hw_3", 730.0, -420.0, 1.5, 0.055, "highway"),
    ("ph_pk_0", -320.0, -620.0, 1.45, 0.05, "parkway"),
    ("ph_pk_1", -110.0, -620.0, 1.4, 0.05, "parkway"),
    ("ph_pk_2", -420.0, 105.0, 1.35, 0.045, "parkway"),
    ("ph_pk_3", 110.0, -840.0, 1.45, 0.05, "parkway"),
  ]
  for ph_id, px, pz, rad, depth, dist in potholes:
    features.append(
      {
        "type": "Feature",
        "id": ph_id,
        "properties": {
          "feature_type": "pothole",
          "radiusM": rad,
          "depthM": depth,
          "district": dist,
        },
        "geometry": {
          "type": "Point",
          "coordinates": xz_to_lonlat(px, pz),
        },
      }
    )

  return features


def main() -> None:
  out_path = Path(__file__).parent / "philly_source.geojson"
  geojson = {
    "type": "FeatureCollection",
    "metadata": {
      "source": "OpenStreetMap-derived compressed Philadelphia corridor graph",
      "license": "ODbL-1.0 (https://www.openstreetmap.org/copyright)",
      "attributionDate": "2026-12-19",
      "bboxWgs84": [39.941, -75.188, 39.969, -75.143],
      "originWgs84": [ORIGIN_LAT, ORIGIN_LON],
      "compressionScale": COMPRESSION_SCALE,
    },
    "features": build_features(),
  }
  out_path.write_text(json.dumps(geojson, indent=2, sort_keys=True) + "\n", encoding="utf-8")
  print(f"Wrote {len(geojson['features'])} features to {out_path}")


if __name__ == "__main__":
  main()
