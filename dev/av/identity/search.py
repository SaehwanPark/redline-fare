"""No vehicle names, game imports, files, camera record or training data.
stdin contains the same 18 numeric standards in a fresh order and images."""

import base64
from io import BytesIO
import json
import math
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import label, find_objects
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lenses import paired


def runs(x, minimum):
  return [(s.start, s.stop) for (s,) in find_objects(label(x)[0]) if s.stop - s.start >= minimum]


def features(buf, method=paired):
  p = np.asarray(Image.open(BytesIO(base64.b64decode(buf))).convert('L'))
  m = p < 255
  y, x = np.nonzero(m)
  if not len(x):
    return {}
  sl = np.s_[y.min() : y.max() + 1, x.min() : x.max() + 1]
  m = m[sl]
  p = p[sl]
  h, w = m.shape
  if h < 36 or w < 90:
    return {}
  top = np.median(m[int(h * 0.035) : int(h * 0.08)].sum(axis=1)) / w
  # A dark window just below the roof. Count dark pixels in the median
  # row rather than including any exterior sky through a wing or mirror.
  band = np.s_[int(0.12 * h) : int(0.26 * h), :]
  glass = np.median(((p[band] < 85) & m[band]).sum(axis=1)) / w
  data = dict(ratio=w / h, top=float(top), glass=float(glass))
  if w > 2 * h:
    # Metres from a constant-scale photographic stand. The two near and
    # two far contact patches give projected axle and track lengths.
    feet = [(i + j) / 2 for i, j in runs(m[-4:].any(axis=0), 8)]
    data.update(width=w * 5, height=h * 5, feet=feet)
    if len(feet) == 4:
      a, b, c, d = feet
      data.update(axle=(c + d - a - b) * 2.5, track=(b + d - a - c) * 2.5)
    elif len(feet) == 2:
      data.update(axle=(feet[-1] - feet[0]) * 5)
    return data
  # Bright shapes in both halves must agree. Exclude plate and sky.
  bright = (p > max(100, np.percentile(p[m], 90))) & m
  bright[: int(h * 0.38)] = False
  bright[int(h * 0.78) :] = False
  lamps = []
  for s in (bright, bright[:, ::-1]):
    regions = []
    for left, right, top, bottom in method(s[:, : int(0.46 * w)]):
      u = (left + right) / 2 / w
      v = (top + bottom) / 2 / h
      dx = (right - left) / w
      dy = (bottom - top) / w
      if dx * dy > 0.0017 and dx > 0.029 and dy > 0.013 and u > 0.015:
        regions.append([u, v, dx, dy])
    lamps.append(sorted(regions))
  pairs = []
  for left in lamps[0]:
    d = [r for r in lamps[1] if abs(r[1] - left[1]) < 0.055 and abs(r[0] - left[0]) < 0.046]
    if d:
      pairs.append([(x + y) * 0.5 for x, y in zip(left, min(d, key=lambda s: abs(s[0] - left[0])))])
  data.update(lamps=pairs)
  return data


def loss(z):
  a = abs(z)
  return a * a if a < 1 else 2 * a - 1


def compare(f, reference):
  length, height, width, base, track, window, roof, lights, lw, lh, ly, inset = reference
  if 'feet' in f:
    kind = f['feet']
    side = len(kind) == 2 and f.get('axle', 0) > 2020
    tilt = loss((f['height'] - height) / 34)
    if side:
      box = loss((f['width'] - length) / 89)
      axle = loss((f['axle'] - base) / 54)
    else:

      def geometry(deg):
        s = math.sin(math.radians(deg))
        c = math.cos(math.radians(deg))
        projected = length * s + width * c - inset
        span = loss((f['width'] - projected) / 95)
        support = 0
        if 'track' in f:
          support = loss((f['axle'] - base * s) / 41) + loss((f['track'] - track * c) / 40)
        return span, support

      box, axle = min((geometry(d / 4) for d in range(167, 196)), key=sum)
    tone = f['glass']
    glass = 0.33 * loss((tone - (window if side else window + 0.091)) / 0.09)
    if tone > 0.83 or tone < 0.08:
      glass = 0
    return dict(height=tilt, outline=box, axle=axle, window=glass)
  # Perspective compresses the more distant roof and exposes the deck.
  # Give rear light landmarks higher confidence than pitch-sensitive height.
  shape = 0.68 * loss((f['ratio'] - (width / height - 0.308)) / 0.103)
  hood = 0.41 * loss((f['top'] - roof) / 0.091)
  glass = 0.33 * loss((f['glass'] - roof - 0.081) / 0.133)
  lamps = f['lamps']
  contrast = 0
  if lamps:
    contrast = 2.9 * abs(len(lamps) - len(lights))
    for x, y, w, h in lamps:
      contrast += min(loss((x - u) / 0.045) for u in lights) / len(lamps)
      contrast += (
        0.57 * loss((w - lw) / 0.066) + 0.64 * loss((h - lh) / 0.05) + 0.48 * loss((y - ly) / 0.076)
      ) / len(lamps)
  return dict(outline=shape, roof=hood, glass=glass, lamps=contrast)


def classify(pixels, standards):
  f = features(pixels)
  if not f:
    return dict(index=None, features={}, rank=[])
  values = []
  for i, reference in enumerate(standards):
    detail = compare(f, reference)
    values.append([sum(detail.values()), i, detail])
  values.sort()
  x, i, _ = values[0]
  sure = x < 10 and values[1][0] - x > 0.075
  return dict(index=i if sure else None, features=f, rank=values)


if __name__ == '__main__':
  standards, images = json.load(sys.stdin)
  print(json.dumps([classify(b, standards) for b in images], allow_nan=False))
