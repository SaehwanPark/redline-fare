"""One recessed undertray wrapping around each axle."""

from kit import sheet
from surface import steps, curve


def floor(base, m):
  section = curve(
    [
      (-2.14, 0.682, 0.489),
      (-1.754, 0.679, 0.583),
      (-1.688, 0.443, 0.652),
      (-1.43, 0.408, 0.723),
      (-1.223, 0.412, 0.727),
      (-0.944, 0.428, 0.623),
      (-0.91, 0.651, 0.558),
      (0, 0.719, 0.516),
      (0.915, 0.685, 0.588),
      (0.949, 0.559, 0.654),
      (1.172, 0.546, 0.731),
      (1.457, 0.559, 0.731),
      (1.693, 0.562, 0.653),
      (1.718, 0.641, 0.587),
      (2.137, 0.675, 0.469),
    ]
  )
  rows = []
  for z in steps(256, -2.14, 2.137):
    x, y = section(z)
    path = [
      (0, 0.187),
      (x - 0.083, 0.151),
      (x - 0.008, 0.161),
      (x, 0.207),
      (x, 0.358),
      (x - 0.024, 0.537),
      (x - 0.044, y - 0.016),
      (x - 0.063, y),
      (0, y),
    ]
    rows.append([(a, b, z) for a, b in path] + [(-a, b, z) for a, b in path[-2:0:-1]])
  sheet('TunnelSides', rows, m['liner'], base, wrap=True, flip=True)


def side(parent, m, x, s, key):
  path = curve(
    [
      (-1.017, 0.012, -0.41),
      (-0.877, 0.028, -0.242),
      (-0.696, 0.055, -0.131),
      (-0.372, 0.14, 0.092),
      (-0.245, 0.185, 0.151),
    ]
  )
  rows = []
  for z in steps(32, -1.017, -0.245):
    dx, y = path(z)
    rows.append(
      [
        (x - s * (dx + u), y + v, z)
        for u, v in [
          (-0.059, 0),
          (-0.055, 0.041),
          (0.023, 0.047),
          (0.051, 0.021),
          (0.058, -0.011),
          (0.035, -0.042),
          (-0.026, -0.053),
        ]
      ]
    )
  sheet('Post' + key, rows, m['seat'], parent, wrap=True, flip=s < 0)
