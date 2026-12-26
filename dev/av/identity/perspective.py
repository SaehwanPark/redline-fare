"""Two rear-view search candidates. Inputs are unlabelled reference arrays and pixels."""

import base64
import json
from io import BytesIO
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import binary_closing, find_objects, label

sys.path.insert(0, str(Path(__file__).resolve().parent))
from search import compare, features, loss


def project(f, spec):
  """Project the roof, outer corners and the lower valance on a pinhole camera.
  Use a common range of pitch and stand-off; no model, metadata or pose input.
  """
  length, height, width, axle, _, _, _, _, _, _, _, inset = spec

  def error(range_mm, eye):
    d = range_mm
    bottom = max(eye / (d + (length - axle) / 2), (eye - 154) / (d + 85))
    top = (eye - height) / (d + 0.57 * length)
    span = width / (d + inset)
    return loss((f['ratio'] - span / (bottom - top)) / 0.083)

  costs = [error(d, eye) for d in (4700, 5200, 5700) for eye in (2390, 2630, 2870)]
  return 0.5 * (min(costs) + sum(costs) / len(costs))


def locate(pixels):
  image = np.asarray(Image.open(BytesIO(base64.b64decode(pixels))).convert('L'))
  y, x = np.where(image < 255)
  a = image[y.min() : y.max() + 1, x.min() : x.max() + 1]
  h, w = a.shape
  # Reject the plate, the sky, broad paint highlights and long bright
  # horizontal strips across the roof. Require dark separation above or below.
  hi = (a >= 145) & (a < 255)
  hi[: int(h * 0.04)] = False
  hi[int(h * 0.578) :] = False
  hi = binary_closing(hi, structure=np.ones((1, max(2, round(w * 0.012)))))
  best = None
  for by, bx in find_objects(label(hi)[0]):
    width = (bx.stop - bx.start) / w
    height = (by.stop - by.start) / w
    if not 0.045 < width < 0.46 or not 0.004 < height < 0.047 or width < 3 * height:
      continue
    if abs((bx.start + bx.stop) / w - 1) > 0.068:
      continue
    ix = slice(bx.start + 1, bx.stop - 1)
    halo = np.r_[a[by.start - 3 : by.start, ix], a[by.stop : by.stop + 3, ix]]
    contrast = float(np.median(a[by, ix])) - float(np.min(np.median(halo, axis=1)))
    fill = float(hi[by, bx].mean())
    if contrast < 49 or fill < 0.51:
      continue
    candidate = (contrast * width * fill, width, (by.start + by.stop) * 0.5 / h)
    best = max(candidate, best) if best else candidate
  return list(best[1:]) if best else None


def rate(buf, standards, mode):
  f = features(buf)
  if not f:
    return dict(index=None, features={}, rank=[])
  rear = 'feet' not in f
  if rear and mode != 'project':
    f['center'] = locate(buf)
  rows = []
  for i, reference in enumerate(standards):
    spec, mark = reference[:12], reference[12]
    detail = compare(f, spec)
    if rear and mode == 'project':
      detail['outline'] = project(f, spec)
    if rear and mode != 'project' and f['center'] and f['lamps']:
      width, y = f['center']
      # A relative elevation, divided by projected body width, so that the
      # near edge of the roof need not be visible to measure this distance.
      gap = (sum(a[1] for a in f['lamps']) / len(f['lamps']) - y) / f['ratio']
      if gap > 0.035:
        detail['center'] = (
          min(5, loss((width - mark[0]) / 0.059) + 0.66 * loss((gap - mark[1]) / 0.067)) if mark else 2.5
        )
        if mode == 'spacing' and mark:
          # Vertical spacing is measured with two symmetric centres.
          # Diffuse ends, missing LED cells or perspective affect width first.
          detail['center'] = min(6, loss((gap - mark[1]) / 0.041) + 0.74 * loss((width - mark[0]) / 0.066))
        if mode == 'support' and mark:
          # Test separate constraints on the roof taper and the elevation
          # of the stop strip. Use joint failure to reject a false match.
          taper = f['glass'] - f['top']
          high = min(abs(gap - mark[1]), abs(y - (spec[10] - mark[1] * f['ratio'])))
          detail['support'] = loss(max(0, (high - 0.031) / 0.033)) + loss(
            max(0, abs(taper - 0.081) - 0.041) / 0.046
          )
          detail['support'] += loss(max(0, abs(f['top'] - spec[6]) - 0.036) / 0.042)
    rows.append([sum(detail.values()), i, detail])
  rows.sort()
  x, i, _ = rows[0]
  return dict(index=i if x < 10 and rows[1][0] - x > 0.075 else None, features=f, rank=rows)


if __name__ == '__main__':
  refs, images = json.load(sys.stdin)
  print(json.dumps([rate(i, refs, sys.argv[1]) for i in images], allow_nan=False))
