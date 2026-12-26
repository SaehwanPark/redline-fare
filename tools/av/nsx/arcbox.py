"""Limit every edge to the cylinder swept around the hinge pin."""

from math import sin, cos
from kit import block, mount, rail, sheet
from surface import steps


def device(p, k, m):
  lid = []
  for z in steps(24, -0.364, -0.008):
    lid.append([(x, 0.205 * z - 0.004 * (x / 0.152) ** 2, z) for x in steps(23, 0.152, -0.152)])
  sheet('Lid' + k, lid, m['coat'], p)
  rail('Crown' + k, lid[0], 0.006, m['coat'], p)
  for s in (-1, 1):
    rows = []
    for a in steps(21, 0.22, 0.599):
      rows.append(
        [
          (s * x, -r * sin(a), -r * cos(a))
          for r, x in [(0.062, 0.146), (0.357, 0.149), (0.37, 0.146), (0.37, 0.137)]
        ]
      )
    sheet('Quadrant' + k + str(s), rows, m['seal'], p, flip=s > 0)
  optics = mount('Parabola' + k, parent=p)
  optics.rotation_euler.x = -0.47
  block('Bowl' + k, (0, 0.01, -0.317), (0.291, 0.127, 0.085), m['gasket'], optics, 0.019)
  block('RimLens' + k, (0, 0.012, -0.351), (0.28, 0.104, 0.021), m['reflector'], optics, 0.007)
  block('Head_' + k, (0, 0.012, -0.361), (0.25, 0.084, 0.011), m['head'], optics, 0.004)
  for i in range(15):
    a = (i - 7) * 0.016
    rail(
      'DiffuserFlute' + k + str(i),
      [(a, y, -0.367) for y in [-0.025, 0.049]],
      0.0014,
      m['lens'],
      optics,
      steps=7,
    )
