"""Narrow flat faces with bonded glazing from base to roof return."""

from kit import block, rail, sheet
from . import pod

continuous = True


def side(group, m, x, s, key):
  sections = []
  for a, y, z in [
    (0.019, -0.409, -1.125),
    (0.026, -0.253, -0.956),
    (0.189, 0.106, -0.299),
    (0.199, 0.13, -0.24),
    (0.187, 0.124, 0.208),
    (0.149, 0.071, 0.585),
  ]:
    u = x - s * a
    sections.append(
      [
        (u + s * dx, y + dy, z + dz)
        for dx, dy, dz in [
          (-0.039, 0.008, 0.016),
          (-0.036, -0.009, 0.034),
          (-0.026, -0.017, 0.045),
          (0.032, -0.017, 0.041),
          (0.044, -0.009, 0.029),
          (0.041, 0.023, -0.024),
          (-0.033, 0.021, -0.021),
        ]
      ]
    )
  sheet('Airbag' + key, sections, m['seat'], group, wrap=True, flip=s < 0)
  rail('Bonding' + key, [r[0] for r in sections], 0.009, m['dark'], group)
  rail('Sash' + key, [r[3] for r in sections], 0.006, m['seal'], group)
  block('Kick' + key, (x - s * 0.202, -0.623, -0.528), (0.549, 0.507, 0.368), m['seat'], group, 0.058)


def panel(spec, g, m, x, w):
  pod.panel(spec, g, m, x, w)
  block('LowerTrim', (x, -0.554, -0.648), (w * 2, 0.221, 0.143), m['gasket'], g, 0.023)
  block('RainRail', (x, 0.128, -0.238), (w * 1.555, 0.042, 0.089), m['seat'], g, 0.017)
