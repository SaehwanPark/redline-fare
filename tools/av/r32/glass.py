"""Window apertures, weather strips, backlight heating wires and hardware."""

from math import cos, sin, tau
from kit import block, rail, sheet
from surface import blend, curve, mix, steps


def surround(base, m, top, side):
  # Separate hood, windscreen, crown and rear glass at their tangent joins.
  can = curve(
    [
      (-0.887, top(-0.887) - 0.011, 0.768),
      (-0.742, 0.91, 0.731),
      (-0.409, 1.14, 0.662),
      (-0.208, 1.254, 0.614),
      (-0.11, 1.289, 0.595),
      (0.077, 1.312, 0.584),
      (0.35, 1.316, 0.584),
      (0.668, 1.302, 0.59),
      (0.813, 1.271, 0.596),
      (1.075, 1.156, 0.638),
      (1.48, 0.966, 0.717),
      (1.646, top(1.646) - 0.002, 0.736),
    ]
  )

  def arc(z, u):
    h, w = can(z)
    return (u * w, h + 0.024 * (1 - u * u), z)

  front = -0.154
  back = 0.783
  for i, (lo, hi, finish) in enumerate(
    [
      (-0.887, -0.812, 'seal'),
      (-0.812, front, 'glass'),
      (front, back, 'coat'),
      (back, 1.603, 'glass'),
      (1.603, 1.646, 'seal'),
    ]
  ):
    rows = [[arc(z, u) for u in steps(32, -1, 1)] for z in steps(48, lo, hi)]
    sheet(['Cowl', 'Windscreen', 'Roof', 'Backlight', 'Tray'][i], rows, m[finish], base, flip=True)
    if finish == 'glass':
      for k, edge in enumerate([rows[0], rows[-1]]):
        rail('GlassSeal' + str(i) + str(k), edge, 0.010, m['seal'], base)
  for j, z in enumerate(steps(11, 0.855, 1.514)):
    rail('Defog' + str(j), [arc(z, u) for u in steps(26, -0.984, 0.984)], 0.00088, m['dark'], base, steps=6)
  for i in range(2):
    root = 0.23 - 0.695 * i
    rail(
      'WiperBase' + str(i),
      [(root, 0.878, -0.818), (root + 0.10, 0.897, -0.784), (root + 0.21, 0.927, -0.737)],
      0.008,
      m['gasket'],
      base,
    )
    rail(
      'Wiper' + str(i),
      [(root - 0.076, 0.912, -0.756), (root + 0.21, 0.93, -0.732), (root + 0.458, 0.941, -0.687)],
      0.009,
      m['seal'],
      base,
    )
  for s, k in [(-1, 'L'), (1, 'R')]:

    def ceiling(z):
      x, h, v = arc(z, s)
      return x + s * 0.009, h - 0.011, v

    def lower(z):
      return s * (0.762 + 0.002 * z), top(z) - 0.012, z

    # Split the door at the actual pillar rather than painting it on glass.
    sequence = [
      (-0.887, -0.803, -0.852, -0.766, 'coat'),
      (-0.803, 0.501, -0.766, 0.588, 'glass'),
      (0.501, 0.564, 0.588, 0.645, 'gloss'),
      (0.564, 0.802, 0.645, 1.176, 'glass'),
      (0.802, 1.64, 1.176, 1.64, 'coat'),
    ]
    for j, (a, b, x, y, finish) in enumerate(sequence):
      rows = []
      for t in steps(28):
        low, high = lower(mix(x, y, t)), ceiling(mix(a, b, t))
        points = []
        for r in steps(12):
          u, v, z = blend(low, high, r)
          points.append((u + s * 0.011 * 4 * r * (1 - r), v, z))
        rows.append(points)
      sheet('SideWindow' + k + str(j), rows, m[finish], base, flip=s < 0)
      if finish == 'glass':
        for n, pts in enumerate(
          [rows[0], rows[-1], [line[-1] for line in rows], [line[0] for line in rows]]
        ):
          rail('Glazing' + k + str(j) + str(n), pts, 0.008, m['gasket'], base)
    rail('Cant' + k, [ceiling(z) for z in steps(92, -0.875, 1.64)], 0.020, m['coat'], base)
    rail('Drip' + k, [arc(z, s * 0.953) for z in steps(60, -0.825, 1.607)], 0.005, m['seal'], base)
    rail(
      'Belt' + k, [(s * 0.768, top(z) + 0.004, z) for z in steps(62, -0.832, 1.444)], 0.012, m['seal'], base
    )
    rail(
      'BeltBead' + k,
      [(s * 0.778, top(z) + 0.007, z) for z in steps(48, -0.796, 1.21)],
      0.003,
      m['dark'],
      base,
    )
    y = top(0.49) - 0.108
    x = s * side(0.49, y)
    block('Pocket' + k, (x, y, 0.46), (0.015, 0.054, 0.194), m['gasket'], base, 0.006)
    block('Handle' + k, (x + s * 0.006, y + 0.01, 0.458), (0.024, 0.031, 0.173), m['coat'], base, 0.009)
    rail(
      'MirrorNeck' + k,
      [(s * 0.745, 0.873, -0.679), (s * 0.822, 0.855, -0.642), (s * 0.91, 0.876, -0.61)],
      0.022,
      m['seal'],
      base,
    )
    block(
      'MirrorBase' + k,
      (s * 0.911, 0.882, -0.617),
      (0.207, 0.098, 0.149),
      m['seal'],
      base,
      0.042,
      (0, -s * 0.23, 0),
    )
    block(
      'MirrorCap' + k,
      (s * 0.914, 0.897, -0.638),
      (0.208, 0.091, 0.117),
      m['coat'],
      base,
      0.043,
      (0, -s * 0.23, 0),
    )
    block(
      'MirrorGlass' + k,
      (s * 0.897, 0.888, -0.544),
      (0.165, 0.067, 0.024),
      m['lens'],
      base,
      0.01,
      (0, -s * 0.23, 0),
    )
    block(
      'SideFlash' + k, (s * side(-0.856, 0.626), 0.626, -0.856), (0.02, 0.034, 0.089), m['pin'], base, 0.009
    )
  path = [(0.716 + 0.063 * cos(t), 1.612 + 0.09 * sin(t)) for t in steps(54, 0, tau)]
  rail('FuelDoor', [(-side(z, y) - 0.003, y, z) for y, z in path], 0.003, m['seal'], base)
