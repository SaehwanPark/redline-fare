"""Design in profile, carve the duct floor from the door and grow a haunch."""

from math import sin, pi
from kit import rail, sheet, block
from surface import steps, mix, well


def build(p, m):
  runs = [
    (-2.132, 0.762, 0.528),
    (-1.529, 0.867, 0.694),
    (-0.811, 0.853, 0.75),
    (0.15, 0.831, 0.784),
    (0.589, 0.878, 0.796),
    (0.925, 0.901, 0.816),
    (1.407, 0.903, 0.819),
    (1.902, 0.884, 0.84),
    (2.115, 0.824, 0.798),
  ]
  for s, k in [(-1, 'L'), (1, 'R')]:
    for i, ((a, x0, y0), (b, x1, y1)) in enumerate(zip(runs, runs[1:])):
      patch = []
      for q in steps(50):
        z = mix(a, b, q)
        x = mix(x0, x1, q) + 0.009 * sin(pi * q)
        y = mix(y0, y1, q)
        floor = well(z, [-1.265, 1.265], 0.36 if z < 0 else 0.367, 0.16, 0.3 if z < 0 else 0.33)
        cut = max(0, min(1, (z + 0.46) / 1.05)) * max(0, min(1, (0.63 - z) / 0.041))
        section = [
          (x - 0.026, floor),
          (x - 0.01, mix(floor, y, 0.116)),
          (x - 0.053 - cut * 0.042, mix(floor, y, 0.235)),
          (x - 0.037 - cut * 0.153, mix(floor, y, 0.37)),
          (x - 0.016 - cut * 0.147, mix(floor, y, 0.672)),
          (x + 0.008, mix(floor, y, 0.739)),
          (x + 0.003, y - 0.062),
          (x - 0.004, y - 0.019),
          (x - 0.029, y),
          (x - 0.14, y + 0.004),
          (0.42, y - 0.024),
          (0, y - 0.047),
        ]
        patch.append([(s * u, v, z) for u, v in section])
      sheet('Fender' + k + str(i), patch, m['coat'], p, flip=s < 0)
      if i in (2, 3, 4):
        rail('Fold' + k + str(i), [r[5] for r in patch], 0.008, m['coat'], p)
    # The air guide faces forward and has a shaded return.
    sheet(
      'Vent' + k,
      [
        [(s * 0.705, 0.337, 0.577), (s * 0.864, 0.324, 0.763)],
        [(s * 0.702, 0.593, 0.585), (s * 0.899, 0.623, 0.772)],
      ],
      m['liner'],
      p,
      flip=s > 0,
    )
    rail(
      'Fin' + k,
      [(s * 0.843, 0.276, 0.121), (s * 0.868, 0.307, 0.661), (s * 0.895, 0.625, 0.773)],
      0.028,
      m['coat'],
      p,
    )
    block('Runner' + k, (s * 0.846, 0.155, -0.02), (0.08, 0.108, 1.709), m['coat'], p, 0.02)
    points = [
      (-0.986, 0.777, 0.72),
      (-0.224, 0.578, 1.118),
      (0.044, 0.553, 1.146),
      (0.404, 0.552, 1.129),
      (0.838, 0.643, 0.958),
      (1.321, 0.755, 0.768),
    ]
    side = []
    for i, (a, b) in enumerate(zip(points, points[1:])):
      for t in steps(18)[:-1]:
        z, x, y = [mix(v, w, t) for v, w in zip(a, b)]
        side.append(
          [
            (s * 0.806, 0.722 + 0.026 * z, z),
            (s * x, y, z),
            (s * x * 0.666, y + 0.023, z),
            (0, y + 0.027, z),
          ]
        )
    sheet('Bubble' + k, side, m['glass'], p, flip=s < 0)
    sheet(
      'BlackRoof' + k,
      [[(x, y + 0.009, z) for x, y, z in row[1:]] for row in side[17:58]],
      m['gloss'],
      p,
      flip=s < 0,
    )
    rail('Cantrail' + k, [row[1] for row in side], 0.021, m['seal'], p)
    rail('Quarter' + k, [(s * 0.803, 0.763, 0.537), (s * 0.574, 1.13, 0.386)], 0.036, m['gloss'], p)
