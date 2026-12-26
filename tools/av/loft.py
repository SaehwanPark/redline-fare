"""Continuous fender stations, a rolled wheel return and unbroken canopy."""

from math import cos, sin, pi, sqrt
from kit import sheet, rail, block


def blend(keys, z):
  for a, b in zip(keys, keys[1:]):
    if z <= b[0]:
      t = max(0, min(1, (z - a[0]) / (b[0] - a[0])))
      return [x + (y - x) * t for x, y in zip(a[1:], b[1:])]
  return keys[-1][1:]


def form(body, spec, m):
  hubs = [w['center'][1:] for w in spec['wheels'][::2]]
  keys = [
    (-2.25, 0.781, -0.259),
    (-2.216, 0.813, -0.208),
    (-2.152, 0.839, -0.186),
    (-1.973, 0.887, -0.16),
    (-1.65, 0.923, -0.138),
    (-1.3, 0.93, -0.117),
    (-0.89, 0.906, -0.091),
    (-0.61, 0.891, -0.082),
    (0, 0.89, -0.083),
    (0.74, 0.912, -0.064),
    (1.24, 0.93, -0.051),
    (1.64, 0.926, -0.041),
    (2, 0.901, -0.053),
    (2.16, 0.872, -0.061),
    (2.224, 0.839, -0.085),
    (2.25, 0.806, -0.151),
  ]
  stations = {l[0] for l in keys}
  for _, z in hubs:
    stations.update([round(z + 0.417 * cos(j * pi / 64), 7) for j in range(65)])
    stations.update([z - 0.42, z + 0.42])
  sections = []
  for z in sorted(stations):
    w, h = blend(keys, z)
    side = -0.831
    for y, hub in hubs:
      if abs(z - hub) < 0.4170001:
        side = y + sqrt(max(0, 0.417**2 - (z - hub) ** 2))
    half = [
      (0.60, side + 0.024),
      (0.84 * w, side + 0.009),
      (0.945 * w, side),
      (0.985 * w, side + 0.01),
      (w, side + 0.022),
      (0.997 * w, 0.72 * side + 0.28 * h),
      (0.982 * w, 0.52 * side + 0.48 * h),
      (0.989 * w, 0.32 * side + 0.68 * h),
      (w, 0.176 * side + 0.824 * h),
      (0.997 * w, h - 0.034),
      (0.983 * w, h - 0.017),
      (0.961 * w, h + 0.002),
      (0.92 * w, h + 0.012),
      (0.851 * w, h + 0.005),
      (0.793 * w, h),
      (0.64 * w, h + 0.009),
      (0.51 * w, h + 0.016),
      (0.39 * w, h + 0.031),
      (0.21 * w, h + 0.037),
    ]
    sections.append(
      [(-x, y, z) for x, y in half] + [(0, h + 0.039, z)] + [(x, y, z) for x, y in half[::-1]]
    )
  sheet('Coachwork', sections, m['coat'], body, flip=True)
  for s in (-1, 1):
    for i, (cy, cz) in enumerate(hubs):
      arch = []
      for k in range(65):
        a = pi * k / 64
        z = cz - 0.418 * cos(a)
        w, _ = blend(keys, z)
        arch.append((s * (w - 0.014), cy + 0.017 + 0.418 * sin(a), z))
      rail(f'Return{i}_{s}', arch, 0.011, m['coat'], body)
    rail(
      'Sill' + str(s),
      [(s * (blend(keys, z)[0] - 0.035), -0.804, z) for z in [-0.95, -0.83, 0.08, 0.75, 0.9]],
      0.024,
      m['black'],
      body,
    )
    rail(
      'Cut' + str(s),
      [
        (s * (blend(keys, z)[0] - 0.008), y, z)
        for y, z in [
          (-0.063, 0.694),
          (-0.105, 0.709),
          (-0.266, 0.72),
          (-0.489, 0.69),
          (-0.735, 0.621),
          (-0.758, 0.58),
        ]
      ],
      0.0035,
      m['seal'],
      body,
    )
    block('Handle' + str(s), (s * 0.899, -0.182, 0.517), (0.029, 0.032, 0.16), m['foil'], body, 0.012)
  outline = [
    (-0.982, -0.064, -0.044, 0.782, 0.734),
    (-0.82, -0.044, 0.026, 0.783, 0.715),
    (-0.568, -0.041, 0.143, 0.79, 0.68),
    (-0.309, -0.038, 0.248, 0.79, 0.642),
    (-0.224, -0.036, 0.283, 0.793, 0.636),
    (-0.11, -0.036, 0.298, 0.794, 0.639),
    (0.208, -0.033, 0.316, 0.797, 0.645),
    (0.492, -0.028, 0.309, 0.802, 0.648),
    (0.685, -0.018, 0.286, 0.804, 0.654),
    (0.774, -0.014, 0.258, 0.805, 0.65),
    (1.211, -0.009, 0.104, 0.798, 0.685),
    (1.494, -0.006, 0.025, 0.775, 0.738),
    (1.569, -0.004, 0.011, 0.77, 0.743),
  ]
  rows = []
  for z, low, top, base, roof in outline:
    side = [
      (base, low - 0.049),
      (base, low),
      (base - 0.014, 0.88 * low + 0.12 * top),
      (0.74 * base + 0.26 * roof, 0.63 * low + 0.37 * top),
      (0.33 * base + 0.67 * roof, 0.26 * low + 0.74 * top),
      (roof + 0.027, top - 0.061),
      (roof + 0.018, top - 0.046),
      (roof, top - 0.03),
      (roof - 0.036, top - 0.019),
      (roof * 0.68, top - 0.008),
    ]
    rows.append([(-x, y, z) for x, y in side] + [(0, top, z)] + [(x, y, z) for x, y in side[::-1]])
  sheet('Canopy', rows, m['glass'], body, flip=True)
  cap = [[(x, y + 0.008, z) for x, y, z in row[7:-7]] for row in rows[4:9]]
  sheet('Crown', cap, m['coat'], body, flip=True)
  for s in (-1, 1):
    edge = 7 if s < 0 else -8
    rail(
      'Header' + str(s),
      [(row[edge][0], row[edge][1] + 0.003, row[edge][2]) for row in rows],
      0.019,
      m['coat'],
      body,
    )
    rail(
      'Belt' + str(s),
      [(s * (b + 0.002), low, z) for z, low, _, b, _ in outline],
      0.012,
      m['seal'],
      body,
    )
    rail(
      'Divider' + str(s),
      [
        (s * 0.799, -0.034, 0.46),
        (s * 0.759, 0.078, 0.447),
        (s * 0.702, 0.182, 0.438),
        (s * 0.654, 0.274, 0.414),
      ],
      0.027,
      m['black'],
      body,
    )
    for j in range(3):
      rail(
        f'Quarter{j}_{s}',
        [
          (s * 0.79, -0.016, 0.83 + 0.045 * j),
          (s * 0.711, 0.127, 0.744 + 0.041 * j),
          (s * 0.664, 0.224, 0.688 + 0.043 * j),
        ],
        0.028,
        m['coat'],
        body,
      )
  for s in (-1, 1):
    rail(
      'Hood seam' + str(s),
      [(s * 0.57, blend(keys, z)[1] + 0.012, z) for z in [-2.15, -1.973, -1.65, -1.3, -0.89]],
      0.0032,
      m['seal'],
      body,
    )
