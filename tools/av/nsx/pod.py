"""Driver-centred instruments; the stack rises separately above the centre tunnel."""

from math import pi, sin, cos
from kit import block, sheet, rail, lathe
from surface import steps
from interior import vent


def side(parent, m, x, s, key):
  post = [
    (x - s * u, y, z)
    for u, y, z in [
      (0.202, 0.123, -0.255),
      (0.164, 0.078, -0.381),
      (0.071, -0.151, -0.81),
      (0.029, -0.282, -1.025),
      (0.023, -0.368, -1.113),
    ]
  ]
  rail('GlassEdge' + key, post, 0.047, m['seat'], parent, steps=16)
  rail('WindSeal' + key, [(u - s * 0.043, y, z + 0.014) for u, y, z in post], 0.007, m['dark'], parent)


def panel(spec, g, m, x, w):
  block('Dash', (x, -0.382, -0.797), (2 * w, 0.185, 0.388), m['seat'], g, 0.079)
  rail('Bead', [(v, -0.355, -0.603) for v in steps(74, x - w, x + w)], 0.004, m['trim'], g)
  rows = []
  for a in steps(53, 0, pi):
    u = 0.215 * cos(a)
    h = -0.353 + 0.154 * sin(a) ** 0.57
    rows.append(
      [
        (u * r, h + y, z)
        for r, y, z in [
          (1, -0.011, -0.527),
          (1.022, -0.004, -0.512),
          (1.04, 0.006, -0.516),
          (1.046, 0.012, -0.549),
          (1.027, 0.001, -0.699),
          (1, -0.03, -0.793),
          (0.923, -0.103, -0.908),
        ]
      ]
    )
  sheet('Binnacle', rows, m['trim'], g)
  rail('RimSeal', [r[2] for r in rows], 0.004, m['seal'], g)
  block('Mask', (0, -0.302, -0.612), (0.404, 0.161, 0.052), m['liner'], g, 0.025, (-0.15, 0, 0))
  for sign in (-1, 1):
    u = sign * 0.191
    k = str(sign)
    block('Satellite' + k, (u, -0.299, -0.545), (0.05, 0.119, 0.081), m['dark'], g, 0.022)
    for j in range(2):
      lathe(
        'Switch' + k + str(j),
        [(0, 0.001), (0, 0.017), (0.022, 0.017), (0.024, 0.015), (0.024, 0.001)],
        m['seat'],
        g,
        axis=2,
        center=(u, -0.279 - 0.047 * j, -0.508),
        steps=32,
      )
    vent('Middle' + k, g, m, x + sign * 0.055, -0.316, -0.573, 0.093, 0.054)
  block('Console', (x, -0.463, -0.645), (0.238, 0.367, 0.174), m['trim'], g, 0.023)
  block('Cassette', (x, -0.451, -0.564), (0.204, 0.153, 0.039), m['seal'], g, 0.009)
  block('Clock', (x, -0.388, -0.541), (0.091, 0.015, 0.011), m['display'], g, 0.004)
  block('Tape', (x, -0.423, -0.543), (0.167, 0.017, 0.008), m['liner'], g, 0.003)
  for i, u in enumerate(steps(6, -0.079, 0.079)):
    block('Select' + str(i), (x + u, -0.451, -0.543), (0.025, 0.014, 0.008), m['trim'], g, 0.002)
  vent('RightOuter', g, m, 0.314, -0.336, -0.588, 0.122, 0.064)
  vent('LeftOuter', g, m, x - w + 0.139, -0.336, -0.588, 0.122, 0.064)
  block('Passenger', (x - 0.342, -0.424, -0.649), (0.414, 0.128, 0.11), m['cloth'], g, 0.027)
