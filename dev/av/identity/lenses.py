import numpy as np
from scipy.ndimage import binary_opening, binary_closing, gaussian_filter1d, label, find_objects


def components(mask):
  h, w = mask.shape
  for by, bx in find_objects(label(mask)[0]):
    yield bx.start, bx.stop, by.start, by.stop


def islands(mask):
  h, w = mask.shape
  thick = binary_opening(mask, iterations=max(1, round(h * 0.009)))
  # Do not close across a small neighbouring indicator before area testing.
  for x, end, y, bottom in components(thick):
    roi = thick[y:bottom, x:end]
    if roi.sum() > 0.00086 * h * w / 0.46:
      yield x, end, y, bottom


def projection(mask):
  h, w = mask.shape
  # Integrate columns. Weak glints between two peaks do not join them.
  signal = gaussian_filter1d(mask.sum(0).astype(float), max(0.7, w * 0.009))
  sections = signal > max(signal.max() * 0.42, h * 0.013)
  for (s,) in find_objects(label(sections)[0]):
    part = mask[:, s]
    row = part.mean(1)
    y = np.flatnonzero(row > 0.23)
    if y.size:
      yield s.start, s.stop, int(y[0]), int(y[-1]) + 1


def joined(mask):
  w = mask.shape[1] / 0.46
  yield from components(binary_closing(mask, iterations=max(1, round(w * 0.009))))


def rail(mask):
  from scipy.ndimage import maximum_filter1d

  h, w = mask.shape
  # First find the prevailing line on the body, outside the plate.
  drive = mask.copy()
  drive[:, int(0.82 * w) :] = False
  drive[: int(h * 0.46)] = False
  strength = gaussian_filter1d(drive.sum(axis=1).astype(float), h * 0.029)
  row = int(strength.argmax())
  band = round(0.07 * h)
  drive[: row - band] = False
  drive[row + band + 1 :] = False
  filled = maximum_filter1d(drive, 3, axis=0)
  xpower = gaussian_filter1d(filled.sum(axis=0).astype(float), w * 0.011)
  for (s,) in find_objects(label(xpower > max(3, xpower.max() * 0.32))[0]):
    y = np.flatnonzero(drive[:, s].mean(1) > 0.14)
    if y.size:
      yield s.start, s.stop, int(y[0]), int(y[-1]) + 1


def cores(mask):
  from scipy.ndimage import distance_transform_edt, maximum_filter

  h, w = mask.shape
  # Place a centre in each thick bright region. Restore concentric rings
  # and vertically paired strips without joining adjacent neighbours.
  bright = mask.copy()
  bright[int(0.7 * h) :, int(0.74 * w) :] = False
  depth = distance_transform_edt(bright)
  seeds = (depth >= max(1.65, h * 0.008)) & (depth == maximum_filter(depth, size=5))
  surround = binary_closing(bright, structure=np.ones((max(2, round(h * 0.033)), 3)))
  for x, end, y, bottom in components(surround):
    if seeds[y:bottom, x:end].any():
      yield x, end, y, bottom


def paired(mask):
  # The principal rear lights are separate from a centre stop strip.
  # Build rectangles from the convex hulls of vertical stacks outside it.
  h, w = mask.shape
  a = mask[:, : int(w * 0.81)].copy()
  a[: int(h * 0.482)] = False
  a[int(h * 0.717) :] = False
  blobs = binary_closing(a, structure=np.ones((max(2, round(h * 0.029)), 3)))
  for x, end, y, bottom in components(blobs):
    if a[y:bottom, x:end].sum() > 0.0024 * h * w and (bottom - y) > 0.019 * h:
      yield x, end, y, bottom


def stripe(mask):
  # A horizontal lamp bay has a large negative space behind it. Find
  # regions between dark gutters rather than grouping bright columns.
  h, w = mask.shape
  a = mask.copy()
  power = gaussian_filter1d(a[:, : int(0.72 * w)].sum(1).astype(float), h * 0.019)
  y = int(np.argmax(power))
  rows = round(h * 0.044)
  band = a[max(0, y - rows) : y + rows]
  power = band.sum(0)
  gaps = power > max(2, power.max() * 0.35)
  for (s,) in find_objects(label(binary_closing(gaps, iterations=1))[0]):
    z = np.flatnonzero(band[:, s].mean(1) > 0.13)
    if z.size:
      yield s.start, s.stop, int(z[0]) + y - rows, int(z[-1]) + 1 + y - rows
