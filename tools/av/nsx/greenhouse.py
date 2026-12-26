"""The black glasshouse wraps past the shoulder and covers the power unit."""

from kit import rail, sheet, block
from surface import steps, curve, mix


def surround(p, m, belt):
  # Central glass and side glass share a curved A rail, but the top
  # brow returns towards the camera instead of cutting right across.
  edge = curve(
    [
      (-1.09, 0.738, 0.714),
      (-0.864, 0.723, 0.827),
      (-0.446, 0.652, 1.045),
      (-0.247, 0.618, 1.127),
      (-0.1, 0.602, 1.142),
      (0.221, 0.581, 1.141),
      (0.398, 0.573, 1.112),
      (0.674, 0.583, 1.032),
      (1.198, 0.668, 0.855),
      (1.4, 0.733, 0.781),
    ]
  )
  roof = curve(
    [
      (-1.09, 0.706),
      (-0.892, 0.817),
      (-0.466, 1.064),
      (-0.286, 1.147),
      (-0.143, 1.166),
      (0.012, 1.17),
      (0.271, 1.165),
      (0.432, 1.137),
      (0.811, 1.013),
      (1.26, 0.851),
      (1.4, 0.814),
    ]
  )
  for s, k in [(-1, 'L'), (1, 'R')]:
    side = []
    for z in steps(97, -1.045, 1.319):
      x, y = edge(z)
      w, h = belt(z)
      side.append(
        [(s * mix(w - 0.042, x, t) - s * 0.008 * t * (1 - t), mix(h - 0.017, y, t), z) for t in steps(14)]
      )
    sheet('SideLight' + k, side, m['glass'], p, flip=s < 0)
    rail('WiperSeal' + k, [r[0] for r in side], 0.015, m['gloss'], p, steps=16)
    rail('ArchRail' + k, [r[-1] for r in side], 0.019, m['gloss'], p, steps=20)

    def point(z, t):
      x, y = edge(z)
      r = roof(z)[0]
      return (s * x * t, r - (r - y) * t**3, z)

    for name, first, last, mat in [
      ('Screen', -1.09, -0.25, 'glass'),
      ('Top', -0.25, 0.381, 'gloss'),
      ('BackGlass', 0.381, 1.391, 'glass'),
    ]:
      sheet(
        name + k,
        [[point(z, t) for t in steps(31, 1, 0)] for z in steps(47, first, last)],
        m[mat],
        p,
        flip=s < 0,
      )
    for z, t in ((-0.25, 'Header'), (0.381, 'BackHeader')):
      rail(t + k, [point(z, v) for v in steps(24, 1, 0)], 0.006, m['gloss'], p)
    for j, z in enumerate(steps(14, 0.584, 1.268)):
      rail('Heat' + k + str(j), [point(z, t) for t in steps(18, 0.966, 0)], 0.00084, m['dark'], p, steps=5)
    # Side intake trim follows the sloping B-pillar, behind the latch.
    points = []
    for t in steps(22):
      z = 0.512 - 0.165 * t
      x, y = edge(z)
      w, h = belt(z)
      points.append((s * mix(w - 0.042, x, t), mix(h - 0.011, y, t), z))
    rail('DoorPost' + k, points, 0.026, m['gloss'], p, steps=18)
    rail('Latch' + k, points[2:8], 0.032, m['dark'], p)
    rail(
      'Stem' + k,
      [(s * 0.76, 0.743, -0.515), (s * 0.852, 0.742, -0.514), (s * 0.925, 0.778, -0.557)],
      0.026,
      m['gloss'],
      p,
    )
    block(
      'Mirror' + k,
      (s * 0.921, 0.803, -0.557),
      (0.185, 0.101, 0.158),
      m['coat'],
      p,
      0.049,
      (-0.043, s * 0.23, 0),
    )
    block(
      'MirrorLip' + k,
      (s * 0.935, 0.801, -0.498),
      (0.17, 0.079, 0.041),
      m['seal'],
      p,
      0.019,
      (0, s * 0.23, 0),
    )
    block(
      'MirrorFace' + k,
      (s * 0.938, 0.802, -0.478),
      (0.154, 0.06, 0.011),
      m['lens'],
      p,
      0.005,
      (0, s * 0.23, 0),
    )
  for j in range(2):
    x = j * 0.636 - 0.552
    rail(
      'Wiper' + str(j),
      [(x, 0.754, -0.973), (x + 0.203, 0.761, -0.966), (x + 0.552, 0.747, -0.993)],
      0.006,
      m['seal'],
      p,
    )


def floor(p, m, inset=False):
  block('Keel', (0, 0.173, 0), (0.819, 0.087, 4.071), m['liner'], p, 0.031)
  block('Sills', (0, 0.311, 0), (1.295 if inset else 1.538, 0.337, 1.687), m['liner'], p, 0.031)
  block('RearPan', (0, 0.263, 1.875), (1.507, 0.167, 0.469), m['liner'], p, 0.02)
  for s, k in [(-1, 'L'), (1, 'R')]:
    for i, (c, r, h, x) in enumerate([(-1.265, 0.345, 0.312, 0.421), (1.265, 0.37, 0.335, 0.544)]):
      wall = []
      for z in steps(64, c - r - 0.012, c + r + 0.012):
        y = h + max(0, (r + 0.02) ** 2 - (z - c) ** 2) ** 0.5
        wall.append([(s * x, 0.155, z), (s * x, y, z), (s * 0.722, y, z)])
      sheet('Tower' + k + str(i), wall, m['liner'], p, flip=s < 0)
      block(
        'EndPlate' + k + str(i),
        (s * 0.65, 0.302, c + (-0.456 if i == 0 else 0.477)),
        (0.349, 0.263, 0.154),
        m['liner'],
        p,
        0.021,
      )
