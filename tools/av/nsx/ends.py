"""Low bumper shells, split lamp bays and a swept rear bridge."""

from kit import block, lathe, rail, sheet, mount
from surface import steps


def band(p, name, direction, profiles, mat):
  rows = []
  for y, x, z, sag in profiles:
    rows.append([(x * t, y + 0.009 * t * t, direction * (z - sag * abs(t) ** 4)) for t in steps(64, -1, 1)])
  sheet(name, rows, mat, p, flip=direction < 0)


def nose(p, m):
  band(
    p,
    'Chin',
    -1,
    [
      (0.107, 0.748, 2.194, 0.182),
      (0.111, 0.798, 2.206, 0.164),
      (0.13, 0.811, 2.207, 0.151),
      (0.154, 0.827, 2.19, 0.132),
      (0.176, 0.817, 2.188, 0.123),
    ],
    m['seal'],
  )
  band(
    p,
    'Nose',
    -1,
    [
      (0.147, 0.82, 2.193, 0.141),
      (0.191, 0.823, 2.207, 0.136),
      (0.277, 0.824, 2.204, 0.127),
      (0.299, 0.837, 2.198, 0.123),
      (0.331, 0.849, 2.212, 0.138),
      (0.349, 0.853, 2.215, 0.144),
      (0.397, 0.848, 2.208, 0.148),
      (0.456, 0.83, 2.197, 0.153),
      (0.488, 0.809, 2.171, 0.162),
      (0.505, 0.765, 2.128, 0.113),
      (0.525, 0.73, 2.053, 0.033),
    ],
    m['coat'],
  )
  # The two front apertures wrap around the long lower lip.
  block('AirDam', (0, 0.242, -2.204), (0.929, 0.129, 0.022), m['gasket'], p, 0.01)
  for j in range(5):
    block('Vane' + str(j), (0, 0.194 + 0.024 * j, -2.217), (0.901, 0.006, 0.007), m['dark'], p, 0.002)
  for x in [-0.36, -0.199, 0.199, 0.36]:
    block('Stay' + str(x), (x, 0.249, -2.217), (0.011, 0.123, 0.007), m['seal'], p, 0.002)
  block('FrontPlate', (0, 0.318, -2.232), (0.339, 0.159, 0.011), m['trim'], p, 0.005)
  for s, k in [(-1, 'L'), (1, 'R')]:
    x = s * 0.648
    for name, y, h, w, z, mat in [
      ('Lower', 0.233, 0.107, 0.282, -2.165, 'gasket'),
      ('Aux', 0.233, 0.072, 0.176, -2.181, 'reflector'),
      ('Housing', 0.392, 0.083, 0.307, -2.155, 'seal'),
      ('Day', 0.388, 0.059, 0.233, -2.166, 'reflector'),
    ]:
      block(name + k, (x, y, z), (w, h, 0.039), m[mat], p, 0.015, (0, -s * 0.29, 0))
    block(
      'Signal_F' + k,
      (s * 0.736, 0.392, -2.145),
      (0.063, 0.06, 0.038),
      m['signal'],
      p,
      0.009,
      (0, -s * 0.336, 0),
    )
    for j in range(13):
      d = (j - 6) * 0.015
      rail(
        'Fresnel' + k + str(j),
        [(x + s * d, y, -2.187 + d * 0.299) for y in [0.363, 0.413]],
        0.0016,
        m['lens'],
        p,
        steps=6,
      )
    rail(
      'Break' + k,
      [
        (s * 0.845, 0.333, -2.071),
        (s * 0.823, 0.325, -2.079),
        (s * 0.519, 0.324, -2.193),
        (s * 0.166, 0.325, -2.222),
      ],
      0.003,
      m['dark'],
      p,
    )
    lathe(
      'Washer' + k,
      [(0, 0.014), (0.008, 0.018), (0.017, 0.012), (0.02, 0.002)],
      m['seal'],
      p,
      axis=1,
      center=(s * 0.578, 0.50, -2.117),
      steps=24,
    )


def rear(p, m, finish=None):
  band(
    p,
    'Diffuser',
    1,
    [
      (0.145, 0.643, 2.115, 0.146),
      (0.184, 0.769, 2.167, 0.095),
      (0.219, 0.787, 2.176, 0.091),
      (0.242, 0.792, 2.169, 0.084),
    ],
    m['gasket'],
  )
  band(
    p,
    'Tail',
    1,
    [
      (0.208, 0.804, 2.167, 0.103),
      (0.241, 0.823, 2.183, 0.102),
      (0.274, 0.829, 2.197, 0.116),
      (0.4, 0.84, 2.203, 0.109),
      (0.494, 0.852, 2.212, 0.118),
      (0.538, 0.855, 2.21, 0.119),
      (0.564, 0.839, 2.197, 0.114),
      (0.585, 0.829, 2.178, 0.098),
      (0.596, 0.831, 2.177, 0.093),
      (0.633, 0.827, 2.183, 0.091),
      (0.81, 0.803, 2.164, 0.106),
      (0.826, 0.781, 2.133, 0.084),
      (0.832, 0.722, 2.113, 0.073),
    ],
    m['coat'],
  )
  band(
    p,
    'LampSurround',
    1,
    [
      (0.594, 0.808, 2.187, 0.099),
      (0.627, 0.806, 2.205, 0.108),
      (0.764, 0.794, 2.19, 0.101),
      (0.803, 0.774, 2.177, 0.101),
    ],
    m['seal'],
  )
  band(
    p,
    'TailGlass',
    1,
    [
      (0.606, 0.798, 2.193, 0.096),
      (0.627, 0.793, 2.209, 0.106),
      (0.77, 0.78, 2.197, 0.10),
      (0.788, 0.765, 2.188, 0.099),
    ],
    m['lacquer'],
  )
  block('Frame', (0, 0.355, 2.209), (0.495, 0.233, 0.035), m['seal'], p, 0.015)
  block('Pocket', (0, 0.356, 2.22), (0.439, 0.185, 0.018), m['liner'], p, 0.007)
  block('Registration', (0, 0.357, 2.234), (0.336, 0.164, 0.01), m['disc'], p, 0.004)
  for s, k in [(-1, 'L'), (1, 'R')]:

    def lights(prefix, xa, xb, low, high, mat, offset):
      rows = []
      for y in steps(6, low, high):
        rows.append(
          [
            (s * t, y, 2.218 - 0.093 * (t / 0.768) ** 4 - 0.082 * (y - 0.612) + offset)
            for t in steps(35, xa, xb)
          ]
        )
      part = mount(prefix + k, (s * (xa + xb) * 0.5, (low + high) * 0.5, 2.15), p)
      origin = (s * (xa + xb) * 0.5, (low + high) * 0.5, 2.15)
      sheet(
        prefix + 'Face' + k,
        [[tuple(v - c for v, c in zip(point, origin)) for point in row] for row in rows],
        m[mat],
        part,
        flip=s < 0,
      )
      return rows

    if finish:
      finish.reflect(p, m, s, k, lights)
    else:
      lights('Brake_', 0.209, 0.674, 0.634, 0.738, 'stop', 0)
      lights('Signal_R', 0.681, 0.76, 0.647, 0.749, 'signal', -0.001)
      lights('Reverse_', 0.116, 0.193, 0.632, 0.694, 'reverse', 0.002)
      for j in range(4):
        rail(
          'Flute' + k + str(j),
          [
            (s * x, 0.641 + 0.026 * j, 2.22 - 0.093 * (x / 0.768) ** 4 - 0.002 * j)
            for x in steps(28, 0.206, 0.673)
          ],
          0.0016,
          m['lacquer'],
          p,
          steps=6,
        )
    rail(
      'CornerLip' + k,
      [(s * t, 0.602, 2.197 - 0.093 * (t / 0.806) ** 4) for t in steps(32, 0.04, 0.801)],
      0.006,
      m['dark'],
      p,
    )
    block(
      'BumperStop' + k,
      (s * 0.694, 0.283, 2.15),
      (0.121, 0.027, 0.014),
      m['lacquer'],
      p,
      0.006,
      (0, s * 0.295, 0),
    )
    block('Underside' + k, (s * 0.598, 0.183, 1.856), (0.216, 0.107, 0.425), m['dark'], p, 0.032)
    lathe(
      'Outlet' + k,
      [(-0.184, 0.06), (0.059, 0.06), (0.069, 0.057), (0.071, 0.052), (0.065, 0.049), (-0.186, 0.049)],
      m['rim'],
      p,
      axis=2,
      center=(s * 0.594, 0.184, 2.137),
    )
    lathe(
      'Bore' + k,
      [(-0.074, 0.001), (-0.074, 0.049), (0.051, 0.049), (0.038, 0.046), (0.034, 0.001)],
      m['liner'],
      p,
      axis=2,
      center=(s * 0.594, 0.184, 2.137),
    )
  for j in range(5):
    block('Keel' + str(j), ((j - 2) * 0.147, 0.157, 1.975), (0.021, 0.061, 0.327), m['liner'], p, 0.008)


def wing(p, m):
  root = mount('Wing', (0, 0.806, 1.96), p)
  for s, k in [(-1, 'L'), (1, 'R')]:
    band = []
    for t in steps(41):
      x = 0.812 * t
      roll = min(1, max(0, (t - 0.79) / 0.21))
      y = 0.117 + 0.011 * t * t - 0.038 * roll * roll
      z = 0.088 - 0.09 * t**3
      band.append(
        [
          (s * x, y + h, z + u)
          for u, h in [
            (-0.119, -0.016),
            (-0.113, -0.006),
            (-0.091, 0.007),
            (-0.036, 0.016),
            (0.063, 0.019),
            (0.108, 0.014),
            (0.13, 0.009),
            (0.135, -0.009),
            (0.129, -0.041),
            (0.111, -0.051),
            (-0.031, -0.056),
            (-0.103, -0.041),
          ]
        ]
      )
    sheet('Airfoil' + k, band, m['coat'], root, wrap=True, flip=s > 0)
    pier = []
    for t in steps(25):
      x = 0.654 + 0.073 * t**0.45
      for_t = [
        (x - 0.024, -0.032),
        (x - 0.002, 0.121),
        (0.801, 0.126),
        (0.846, 0.043),
        (0.846, -0.143),
        (0.794, -0.21),
        (x + 0.011, -0.164),
      ]
      pier.append([(s * u, -0.036 + 0.145 * t, z + 0.133 - 0.082 * t) for u, z in for_t])
    sheet('Bridge' + k, pier, m['coat'], root, wrap=True, flip=s < 0)
  block('CenterLens', (0, 0.102, 0.223), (0.616, 0.032, 0.013), m['lacquer'], root, 0.006)
  block('ThirdLight', (0, 0.103, 0.232), (0.599, 0.017, 0.009), m['stop'], root, 0.004)
