"""Driver-facing vanes behind the pop-ups and a deep, forward-facing slot."""

from kit import block, mount, rail, sheet
from surface import curve, steps


def shield(p, m, pivot, x, s, k):
  block('LampScreen' + k, (x, 0.509, -2.029), (0.337, 0.109, 0.017), m['seal'], p, 0.004)
  sheet(
    'BridgeNose' + k,
    [
      [(x + 0.168 * t, y, z + 0.006 * t * t) for t in steps(16, -1, 1)]
      for z, y in [(-2.102, 0.51), (-2.048, 0.558), (-2.022, 0.562)]
    ],
    m['coat'],
    p,
    flip=True,
  )
  for n, side in enumerate([-1, 1]):
    block(
      'Border' + k + str(n),
      (x + side * 0.164, 0.588, -1.819),
      (0.024, 0.031, 0.41),
      m['coat'],
      p,
      0.007,
      (-0.207, 0, 0),
    )
  block('Close' + k, (x, 0.64, -1.615), (0.349, 0.016, 0.02), m['coat'], p, 0.005)
  block('Beak' + k, (0, -0.099, -0.369), (0.294, 0.049, 0.014), m['seal'], pivot, 0.005)


def channel(p, m, rows, s, k, shoulder):
  # The throat has a recessed lower edge. Set the duct panels behind
  # the fender's tangent and match a deep corner with a separate cap.
  cavity = []
  upper = []
  for t in steps(24):
    z = 0.574 + 0.121 * t
    x = 0.733 + 0.092 * t * t
    cavity.append(
      [
        (s * (x + dx), y, z + dz)
        for dx, y, dz in [
          (0.067, 0.304, 0.002),
          (0.002, 0.329, 0.007),
          (-0.009, 0.465, 0.044),
          (0.028, 0.581, 0.073),
        ]
      ]
    )
    upper.append(
      [
        (s * xx, y, 0.786 + 0.015 * t)
        for xx, y in [
          (0.805, 0.295),
          (0.863, 0.308),
          (0.894, 0.349),
          (0.894, 0.549),
          (0.868, 0.582),
          (0.812, 0.591),
        ]
      ]
    )
  sheet('Plenum' + k, cavity, m['gasket'], p, flip=s < 0)
  sheet('Return' + k, upper, m['coat'], p, flip=s < 0)
  rail(
    'BladeEdge' + k,
    [
      (s * 0.854, 0.283, 0.286),
      (s * 0.859, 0.291, 0.569),
      (s * 0.88, 0.307, 0.699),
      (s * 0.886, 0.373, 0.743),
      (s * 0.895, 0.574, 0.784),
      (s * 0.893, 0.599, 0.748),
      (s * 0.884, 0.604, 0.593),
    ],
    0.014,
    m['coat'],
    p,
  )
  seam = []
  for row in rows:
    z = row[0][-1]
    if -0.758 < z < 0.32:
      seam.append(row[1])
    if 0.396 < z < 0.408:
      seam.extend(row[2:7])
      break
  seam.extend([(s * 0.872, 0.624, 0.517), (s * 0.86, 0.742, 0.502)])
  rail('Shut' + k, seam, 0.003, m['seal'], p)
  rail('Lock' + k, [(s * 0.866, 0.681, 0.46), (s * 0.862, 0.692, 0.457)], 0.014, m['dark'], p)


def wing(p, m):
  root = mount('Wing', (0, 0.806, 1.919), p)
  for s, k in [(-1, 'L'), (1, 'R')]:
    # Rear bridge lands on a ramp moulded into each quarter.
    ramp = curve(
      [
        (-0.31, 0.025, 0.751),
        (-0.242, 0.037, 0.746),
        (-0.092, 0.095, 0.719),
        (0.026, 0.13, 0.701),
        (0.174, 0.129, 0.691),
        (0.219, 0.106, 0.716),
      ]
    )
    pier = []
    for z in steps(40, -0.309, 0.218):
      y, x = ramp(z)
      w = 0.846 - 0.033 * ((z + 0.309) / 0.528) ** 2
      pier.append(
        [
          (s * u, v, z)
          for u, v in [
            (x + 0.026, -0.049),
            (x, 0.034 * y),
            (x + 0.006, 0.84 * y),
            (x + 0.018, y),
            (w - 0.036, y + 0.002),
            (w - 0.012, 0.98 * y),
            (w, 0.69 * y),
            (w, -0.051),
          ]
        ]
      )
    sheet('Riser' + k, pier, m['coat'], root, flip=s < 0, wrap=True)
    tip = []
    for t in steps(34):
      tip.append(
        [
          (s * t * 0.787, y - 0.008 * t * t, z - 0.049 * t**5)
          for y, z in [
            (0.106, 0.001),
            (0.122, 0.02),
            (0.135, 0.081),
            (0.138, 0.199),
            (0.127, 0.255),
            (0.093, 0.258),
            (0.079, 0.214),
            (0.077, 0.136),
            (0.088, 0.013),
          ]
        ]
      )
    sheet('Blade' + k, tip, m['coat'], root, wrap=True, flip=s > 0)
  block('Window', (0, 0.108, 0.26), (0.62, 0.047, 0.032), m['lacquer'], root, 0.011)
  block('Center', (0, 0.111, 0.278), (0.56, 0.024, 0.008), m['stop'], root, 0.003)
