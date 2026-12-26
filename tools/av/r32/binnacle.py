"""Swept crash pad with an arched instrument binnacle facing the driver."""

from math import pi, sin, cos
from kit import block, mount, rail, sheet
from interior import gauges, vent
from surface import steps


def panel(spec, group, m, center, half):
  rows = []
  for x in steps(62, center - half, center + half):
    t = (x - center) / half
    z = 0.052 * t * t
    y = 0.017 * t
    rows.append(
      [
        (x, y + h, z + d)
        for h, d in [
          (-0.52, -0.592),
          (-0.364, -0.598),
          (-0.322, -0.641),
          (-0.297, -0.72),
          (-0.296, -0.88),
          (-0.327, -0.989),
          (-0.397, -1.14),
        ]
      ]
    )
  sheet('Coaming', rows, m['seat'], group, flip=True)
  rail('DashSeam', [r[2] for r in rows], 0.003, m['stitch'], group)
  hood = []
  for t in steps(42, 0, pi):
    x = 0.221 * cos(t)
    h = 0.136 * (sin(t) ** 0.68)
    hood.append([(x, -0.346 + h + 0.008 * k, -0.511 - 0.081 * k) for k in (0, 0.16, 0.85, 1.6, 2.1)])
  sheet('Brow', hood, m['trim'], group)
  rail('BrowLip', [r[0] for r in hood], 0.008, m['seal'], group, steps=16)
  block('Cluster', (0, -0.292, -0.608), (0.413, 0.144, 0.052), m['liner'], group, 0.021, (-0.19, 0, 0))
  block('DashJoint', (0, -0.383, -0.596), (0.449, 0.093, 0.093), m['seal'], group, 0.018)
  tray = mount('Console', (center, -0.411, -0.589), group)
  tray.rotation_euler.z = -0.197
  block('Radio', (0, -0.053, -0.047), (0.245, 0.314, 0.147), m['seat'], tray, 0.018, (-0.18, 0, 0))
  for i in [-1, 1]:
    vent('HVAC' + str(i), tray, m, i * 0.057, 0.062, 0.015, 0.093, 0.045)
  gauges(tray, m, 0, -0.017, 0.038)
  vent('Outboard', group, m, 0.298, -0.33, -0.501, 0.115, 0.043)
  vent('Outside', group, m, center - half + 0.137, -0.342, -0.558, 0.143, 0.056)
  for i in [-1, 1]:
    block('Keys' + str(i), (i * 0.19, -0.299, -0.533), (0.034, 0.112, 0.066), m['seat'], group, 0.012)
    for j in range(3):
      block(
        'Key' + str(i) + str(j),
        (i * 0.193, -0.256 - 0.034 * j, -0.5),
        (0.027, 0.021, 0.018),
        m['trim'],
        group,
        0.006,
      )
  block('Glovebox', (center - 0.363, -0.434, -0.591), (0.454, 0.165, 0.122), m['cloth'], group, 0.018)
