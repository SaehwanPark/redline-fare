"""Compare independent suspension and wheel opening origins for the pilot."""

import json
from math import dist
from pathlib import Path
from statistics import median
from sys import argv

folder = Path(argv[1])
contract = json.loads((folder / 'contract.json').read_bytes())
triangles = json.loads((folder / 'legacy.json').read_bytes())


def datum():
  return [w['center'] for w in contract['wheels']]


def recover():
  # The two rolled edges are constant-x semicircles. Fit each directly
  # from the old triangles, with no suspension or axle inputs.
  source = triangles['paint']
  vertices = set(zip(source[0::3], source[1::3], source[2::3]))
  out = []
  for fore in [-1, 1]:
    for side in [-1, 1]:
      planes = {}
      for x, y, z in vertices:
        if side * x > 0.85 and 0.85 < fore * z < 1.9 and -0.7 < y < -0.19:
          planes.setdefault(x, set()).add((y, z))
      fits = []
      for x, pairs in planes.items():
        if len(pairs) < 17:
          continue
        low = min(y for y, z in pairs)
        ends = [z for y, z in pairs if abs(y - low) < 1e-5]
        if len(ends) != 2:
          continue
        center = (low, sum(ends) / 2)
        radius = abs(ends[1] - ends[0]) / 2
        if radius > 0.37 and max(abs(dist(center, p) - radius) for p in pairs) < 0.0001:
          fits.append(center)
      if not fits:
        raise ValueError('missing arch')
      # Track is the one lateral constraint not defined by the outer skin.
      out.append(
        [
          side * abs(contract['wheels'][0]['center'][0]),
          median(y for y, z in fits),
          median(z for y, z in fits),
        ]
      )
  return out


if __name__ == '__main__':
  for label, fn in [('datum', datum), ('recover', recover)]:
    root = folder / label
    root.mkdir(exist_ok=True)
    result = fn()
    (root / 'guide.json').write_text(json.dumps(result))
    print(label, [round(dist(a, b) * 1000, 4) for a, b in zip(result, datum(), strict=True)])
