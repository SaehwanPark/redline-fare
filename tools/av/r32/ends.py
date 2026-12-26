"""Stacked projector housings, recessed lens barrels, rear airfoil and lips."""

from kit import block, lathe, rail, sheet, mount, mesh
from surface import mix, steps


def face(base, m, detail=None, underbody=None):
  def band(label, d, levels, mat):
    rows = []
    for y, w, z, edge in levels:
      rows.append([(w * v, y, d * mix(z, edge, abs(v) ** 5)) for v in steps(46, -1, 1)])
    sheet(label, rows, m[mat], base, flip=d < 0)

  # Pressed valances have their own profile across the nose and tail.
  band(
    'Dam',
    -1,
    [
      (0.129, 0.773, 2.227, 2.059),
      (0.147, 0.839, 2.262, 2.089),
      (0.161, 0.84, 2.27, 2.096),
      (0.184, 0.83, 2.257, 2.123),
      (0.217, 0.818, 2.241, 2.13),
    ],
    'gasket',
  )
  band(
    'Chin',
    -1,
    [
      (0.183, 0.82, 2.244, 2.106),
      (0.211, 0.826, 2.252, 2.122),
      (0.232, 0.826, 2.248, 2.136),
      (0.398, 0.815, 2.218, 2.158),
      (0.426, 0.818, 2.25, 2.153),
      (0.455, 0.815, 2.2725, 2.151),
      (0.51, 0.804, 2.267, 2.151),
      (0.539, 0.794, 2.238, 2.15),
      (0.56, 0.787, 2.22, 2.162),
    ],
    'coat',
  )
  band(
    'Forehead',
    -1,
    [
      (0.528, 0.786, 2.216, 2.123),
      (0.642, 0.784, 2.199, 2.163),
      (0.669, 0.781, 2.207, 2.168),
      (0.686, 0.779, 2.194, 2.168),
      (0.693, 0.754, 2.148, 2.165),
    ],
    'coat',
  )
  band(
    'Tail',
    1,
    [
      (0.23 if detail else 0.16, 0.771, 2.113, 2.056),
      (0.249, 0.78, 2.155, 2.092),
      (0.286, 0.79, 2.21, 2.126),
      (0.381, 0.808, 2.256, 2.146),
      (0.519, 0.808, 2.2725, 2.147),
      (0.552, 0.802, 2.262, 2.148),
      (0.57, 0.799, 2.237, 2.15),
      (0.59, 0.788, 2.215, 2.163),
    ],
    'coat',
  )
  band(
    'Fold',
    1,
    [
      (0.558, 0.796, 2.225, 2.133),
      (0.573, 0.79, 2.243, 2.147),
      (0.585, 0.79, 2.226, 2.157),
      (0.592, 0.788, 2.211, 2.17),
    ],
    'seal',
  )
  band(
    'Transom',
    1,
    [
      (0.574, 0.79, 2.214, 2.15),
      (0.618, 0.789, 2.224, 2.17),
      (0.845, 0.788, 2.208, 2.171),
      (0.874, 0.787, 2.201, 2.17),
      (0.89, 0.787, 2.19, 2.17),
      (0.901, 0.725, 2.168, 2.17),
    ],
    'coat',
  )
  # Radiator, intake surrounds, fine intercooler tubes and centre split.
  block('Mouth', (0, 0.319, -2.239), (1.054, 0.191, 0.032), m['gasket'], base, 0.014)
  block('Core', (0, 0.313, -2.251), (0.864, 0.146, 0.015), m['dark'], base, 0.005)
  for i, y in enumerate(steps(10, 0.25, 0.375)):
    block('Vane' + str(i), (0, y, -2.261), (0.853, 0.004, 0.005), m['rim'], base, 0.001)
  for i, x in enumerate(steps(6, -0.36, 0.36)):
    block('Stay' + str(i), (x, 0.316, -2.264), (0.012, 0.151, 0.006), m['seal'], base, 0.002)
  block('Grille', (0, 0.612, -2.211), (0.737, 0.114, 0.024), m['gasket'], base, 0.009)
  for i, y in enumerate([0.577, 0.61, 0.64]):
    block('Slat' + str(i), (0, y, -2.226), (0.696, 0.009, 0.018), m['dark'], base, 0.004)
  rail(
    'HoodGap',
    [(x, 0.674, -2.202 + 0.032 * abs(x / 0.75) ** 4) for x in steps(56, -0.75, 0.75)],
    0.005,
    m['seal'],
    base,
  )
  block('Pan', (0, 0.202, 0), (0.917, 0.07, 4.275), m['liner'], base, 0.023)
  if underbody:
    underbody.floor(base, m)
  else:
    block('Tub', (0, 0.386, 0), (1.052, 0.298, 4.267), m['liner'], base, 0.045)
  block('DoorBeam', (0, 0.386, 0), (1.568, 0.337, 1.793), m['liner'], base, 0.032)
  # On the actual coupe the registration pocket is set below the lenses.
  block('Recess', (0, 0.427, 2.267), (0.544, 0.194, 0.017), m['seal'], base, 0.008)
  block('RegGasket', (0, 0.421, 2.273), (0.402, 0.156, 0.016), m['dark'], base, 0.007)
  block('Registration', (0, 0.423, 2.281), (0.376, 0.131, 0.009), m['disc'], base, 0.003)
  block('DeckRecess', (0, 0.728, 2.221), (0.619, 0.185, 0.027), m['dark'], base, 0.012)
  block('DeckStrip', (0, 0.73, 2.233), (0.604, 0.166, 0.012), m['coat'], base, 0.005)
  rail(
    'DeckGap',
    [(x, 0.867, 2.204 - 0.024 * abs(x / 0.76) ** 5) for x in steps(40, -0.76, 0.76)],
    0.004,
    m['seal'],
    base,
  )
  for s, k in [(-1, 'L'), (1, 'R')]:
    block(
      'Duct' + k,
      (s * 0.645, 0.324, -2.209),
      (0.208, 0.156, 0.046),
      m['seal'],
      base,
      0.018,
      (0, -s * 0.17, 0),
    )
    for j in range(2):
      block(
        'DuctBar' + k + str(j),
        (s * 0.651, 0.3 + 0.045 * j, -2.234),
        (0.175, 0.008, 0.016),
        m['coat'],
        base,
        0.003,
        (0, -s * 0.17, 0),
      )
    block(
      'FrontHousing' + k,
      (s * 0.53, 0.606, -2.208),
      (0.356, 0.138, 0.042),
      m['seal'],
      base,
      0.018,
      (0, -s * 0.102, 0),
    )
    for j, x in enumerate([0.409, 0.545, 0.638]):
      z = -2.239 + 0.102 * (x - 0.53)
      r = [0.042, 0.047, 0.025][j]
      key = k + str(j)

      def lens(name, profile, mat):
        lathe(name, profile, m[mat], base, 2, (s * x, 0.606, z))

      lens(
        'Bevel' + key,
        [(0.01, r * 0.66), (0.012, r + 0.008), (-0.01, r + 0.003), (-0.012, r - 0.002), (0.002, r * 0.66)],
        'foil',
      )
      lens('Reflect' + key, [(0.01, 0.001), (0.011, r * 0.8), (-0.005, r * 0.806), (-0.008, 0.001)], 'lens')
      lens(
        'Head_' + k if j == 0 else 'Bulb' + key,
        [(0.003, 0.0008), (0.003, r * 0.67), (-0.007, r * 0.72), (-0.014, r * 0.48), (-0.016, 0.0008)],
        'head',
      )
    block(
      'Signal_F' + k,
      (s * 0.737, 0.602, -2.19),
      (0.114, 0.115, 0.055),
      m['signal'],
      base,
      0.023,
      (0, -s * 0.35, 0),
    )
    for j in range(5):
      block(
        'AmberRib' + str(j) + k,
        (s * (0.701 + j * 0.016), 0.602, -2.232 + 0.006 * j),
        (0.006, 0.077, 0.008),
        m['pin'],
        base,
        0.002,
        (0, -s * 0.35, 0),
      )
    block(
      'RearGasket' + k,
      (s * 0.547, 0.725, 2.204),
      (0.485, 0.226, 0.048),
      m['gasket'],
      base,
      0.023,
      (0, s * 0.045, 0),
    )
    block(
      'RearBezel' + k,
      (s * 0.547, 0.725, 2.217),
      (0.477, 0.214, 0.038),
      m['dark'],
      base,
      0.015,
      (0, s * 0.045, 0),
    )
    if detail:
      block('Reverse_' + k, (s * 0.236, 0.428, 2.273), (0.055, 0.054, 0.012), m['reverse'], base, 0.005)
      block('Signal_R' + k, (s * 0.543, 0.724, 2.242), (0.027, 0.053, 0.017), m['signal'], base, 0.007)
      block('Blinker' + k, (s * 0.543, 0.724, 2.251), (0.022, 0.044, 0.004), m['pin'], base, 0.0015)
    else:
      block('Reverse_' + k, (s * 0.32, 0.518, 2.273), (0.081, 0.033, 0.008), m['reverse'], base, 0.003)
    block(
      'RearReflector' + k,
      (s * 0.696, 0.344, 2.184),
      (0.095, 0.037, 0.018),
      m['lacquer'],
      base,
      0.008,
      (0, s * 0.326, 0),
    )
    for j, x in enumerate([0.427, 0.66]):
      z = 2.24 - j * 0.011
      name = k + str(j)

      def lens(part, profile, mat):
        lathe(part, profile, m[mat], base, 2, (s * x, 0.727, z), steps=80)

      lens(
        'Collar' + name,
        [(-0.018, 0.084), (-0.019, 0.101), (-0.006, 0.104), (0.004, 0.101), (0.006, 0.092)],
        'gasket',
      )
      lens('Lip' + name, [(-0.015, 0.085), (0.002, 0.096), (0.011, 0.095), (0.013, 0.09)], 'lacquer')
      lens('Running' + name, [(-0.011, 0.078), (0.013, 0.091), (0.016, 0.089), (0.016, 0.081)], 'run')
      lens(
        'Brake_' + k if not j else 'OuterStop' + k,
        [(-0.01, 0.047), (-0.01, 0.083), (0.012, 0.084), (0.018, 0.075), (0.019, 0.059), (0.016, 0.052)],
        'stop',
      )
      lens(
        'Reflector' + name, [(-0.013, 0.001), (-0.014, 0.055), (0.013, 0.054), (0.016, 0.001)], 'lacquer'
      )
      lens(
        ('CentreOuter' if detail else 'Signal_R') + k if j else 'Inner' + k,
        [(0.009, 0.001), (0.011, 0.043), (0.017, 0.042), (0.019, 0.001)],
        'signal' if j and not detail else 'stop',
      )
      for i, r in enumerate([0.046, 0.056, 0.076]):
        lens(
          'Prism' + str(i) + name,
          [(0.012, r - 0.001), (0.021, r - 0.001), (0.021, r + 0.001), (0.012, r + 0.001)],
          'lacquer',
        )
  if detail:
    detail.refine(base, m)
  for j, x in enumerate([-0.535] if detail else [-0.567, -0.47]):
    lathe(
      'TailPipe' + str(j),
      [(-0.178, 0.034), (-0.178, 0.044), (0.021, 0.043), (0.024, 0.041), (0.024, 0.037)],
      m['foil'],
      base,
      2,
      (x, 0.222, 2.225),
    )
    lathe(
      'Soot' + str(j),
      [(-0.04, 0.001), (-0.04, 0.038), (0.018, 0.037), (0.012, 0.001)],
      m['liner'],
      base,
      2,
      (x, 0.222, 2.225),
    )


def wing(base, m, fixed=False):
  support = mount('Wing', (0, 0.924, 2.054), base)
  for s, tag in [(-1, 'L'), (1, 'R')]:
    rows = []
    for t in steps(16):
      x = s * (0.659 + 0.027 * t)
      y = -0.035 + 0.158 * t
      z = 0.03 - 0.016 * t
      rows.append(
        [
          (x + 0.036 * (1.18 - 0.31 * t) * u, y, z + 0.093 * v)
          for u, v in [
            (-1, -0.72),
            (-0.88, -1),
            (0.85, -1),
            (1, -0.74),
            (1, 0.8),
            (0.8, 1),
            (-0.8, 1),
            (-1, 0.84),
          ]
        ]
      )
    sheet('Stay' + tag, rows, m['coat'], support, wrap=True, flip=fixed)
  # Blunt leading edge, fine trailing edge, rounded spanwise tips.
  points = []
  path = [
    (-0.115, -0.009),
    (-0.111, 0.006),
    (-0.093, 0.017),
    (-0.058, 0.026),
    (-0.011, 0.028),
    (0.055, 0.023),
    (0.117, 0.019),
    (0.127, 0.012),
    (0.124, 0.005),
    (0.079, 0.001),
    (-0.042, -0.026),
    (-0.097, -0.024),
  ]
  for x in [
    -0.749,
    -0.747,
    -0.741,
    -0.722,
    -0.685,
    -0.55,
    -0.3,
    0,
    0.3,
    0.55,
    0.685,
    0.722,
    0.741,
    0.747,
    0.749,
  ]:
    f = min(1, 0.19 + (0.749 - abs(x)) / 0.015)
    points.append(
      [
        (x, 0.12 + f * y + 0.009 * (x / 0.75) ** 2, 0.017 + f * z - 0.034 * (x / 0.75) ** 2)
        for z, y in path
      ]
    )
  sheet('Airfoil', points, m['coat'], support, wrap=True, flip=not fixed)
  for i, row in enumerate([points[0], points[-1]]):
    mesh(
      'WingTip' + str(i),
      row,
      [tuple(range(len(row)))[:: 1 if bool(i) == fixed else -1]],
      m['coat'],
      support,
    )
  if not fixed:
    block('ThirdLight', (0, 0.109, 0.124), (0.384, 0.019, 0.015), m['stop'], support, 0.006)
