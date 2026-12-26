"""Continuous shoulders return around the moulded bumpers."""

from kit import block, material, rail, sheet
from surface import steps


def lower(z):
  return 0.149 + 0.084 * min(1, max(0, (z - 1.711) / 0.407))


def refine(base, m):
  lens = material('Quartz', 0xDDEAF3, 0.055, 0.29)
  lens.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = 0.35
  lens.surface_render_method = 'BLENDED'
  for s, k in [(-1, 'L'), (1, 'R')]:
    for d, key, bottom, top in [(-1, 'Front', 0.154, 0.54), (1, 'Rear', 0.248, 0.587)]:
      rows = []
      for t in steps(39):
        z = d * (1.716 + 0.5 * t)
        x = 0.857 - 0.018 * t - 0.051 * t**6
        row = []
        for y, dx in [
          (bottom, -0.074),
          (bottom + 0.013, -0.047),
          (bottom + 0.041, -0.024),
          (0.31, -0.015),
          (0.425, 0.002),
          (0.48, 0.003),
          (top - 0.025, 0),
          (top, -0.011),
        ]:
          row.append((s * (x + dx), y, z - d * 0.056 * (1 - abs((y - 0.42) * 2)) * t**5))
        rows.append(row)
      sheet(key + 'Return' + k, rows, m['coat'], base, flip=d * s < 0)
      rail(key + 'Line' + k, [row[-1] for row in rows], 0.008, m['gasket'], base)
      rail(key + 'Bead' + k, [row[1] for row in rows], 0.008, m['dark'], base)
    # Shallow amber triangular corner running into a curved lens cover.
    rows = []
    for t in steps(14):
      z = -2.215 + 0.257 * t
      x = 0.763 + 0.071 * (1 - (1 - t) ** 3)
      h = 0.065 - 0.043 * t
      rows.append(
        [
          (s * (x + dx), 0.602 + h * u, z)
          for u, dx in [(-1, -0.012), (-0.87, 0), (0.47, 0.001), (1, -0.014)]
        ]
      )
    sheet('Corner' + k, rows, m['pin'], base, flip=s < 0)
    outer = []
    for v in steps(10):
      outer.append(
        [
          (
            s * (0.343 + 0.348 * t + 0.048 * v * (1 - t)),
            0.547 + 0.125 * v,
            -2.272 + 0.031 * t + 0.008 * (2 * v - 1) ** 2,
          )
          for t in steps(23)
        ]
      )
    sheet('Cover' + k, outer, lens, base, flip=s > 0)
    for j, row in enumerate([outer[0], outer[-1]]):
      rail('Line' + k + str(j), row, 0.006, m['dark'], base)
    rail(
      'Bridge' + k,
      [
        (s * 0.796, 0.588, 2.16),
        (s * 0.769, 0.596, 2.205),
        (s * 0.614, 0.598, 2.226),
        (s * 0.317, 0.598, 2.237),
      ],
      0.006,
      m['dark'],
      base,
    )
    block('Bolt' + k, (s * 0.415, 0.29, 2.223), (0.024, 0.021, 0.02), m['rim'], base, 0.006)
    rail(
      'ShadowLine' + k,
      [
        (s * 0.851, 0.449, -1.73),
        (s * 0.846, 0.453, -1.81),
        (s * 0.832, 0.454, -2.02),
        (s * 0.812, 0.46, -2.14),
      ],
      0.005,
      m['dark'],
      base,
    )
  # A bowed rear skirt catches a low highlight clear of the pavement.
  rows = []
  for y, z in [(0.215, 2.14), (0.238, 2.18), (0.26, 2.207), (0.276, 2.214)]:
    rows.append([(0.771 * t, y + 0.016 * t * t, z - 0.121 * abs(t) ** 5) for t in steps(36, -1, 1)])
  sheet('LowerHem', rows, m['dark'], base)
