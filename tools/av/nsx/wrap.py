"""One soft upper dash sweeps over the meter; the console faces the driver."""

from kit import block, rail, sheet, mount, lathe
from surface import steps, cubic
from interior import vent


def side(parent, m, x, s, key):
  points = [
    (x - s * u, y, z)
    for u, y, z in [
      (0.208, 0.135, -0.236),
      (0.159, 0.072, -0.384),
      (0.047, -0.19, -0.85),
      (0.017, -0.347, -1.09),
    ]
  ]
  line = [cubic(points, f) for f in steps(18)]
  rail('PillarCap' + key, line, 0.051, m['seat'], parent, steps=20)
  rail(
    'CoverLine' + key,
    [(u - 0.041 * s, y, z + 0.016) for u, y, z in line],
    0.011,
    m['trim'],
    parent,
    steps=12,
  )
  block('Flange' + key, (x - s * 0.03, -0.35, -0.963), (0.121, 0.144, 0.264), m['seat'], parent, 0.049)


def panel(spec, g, m, x, w):
  pad = []
  for u in steps(123, x - w, x + w):
    d = (u - x) / w
    y = max(0, 1 - (u / 0.235) ** 2) ** 0.76
    z = 0.071 * d * d
    pad.append(
      [
        (u, h + dh * y, z + dist + dd * y)
        for h, dh, dist, dd in [
          (-0.489, 0, -0.609, 0),
          (-0.348, 0.049, -0.598, -0.046),
          (-0.314, 0.102, -0.602, 0.061),
          (-0.298, 0.104, -0.625, 0.093),
          (-0.289, 0.105, -0.669, 0.078),
          (-0.294, 0.068, -0.827, 0),
          (-0.324, 0.01, -0.991, 0),
          (-0.356, 0, -1.123, 0),
        ]
      ]
    )
  sheet('Wrap', pad, m['seat'], g, flip=True)
  rail('Through', [r[3] for r in pad], 0.004, m['stitch'], g)
  rail('Rolled', [r[2] for r in pad], 0.009, m['dark'], g)
  block('Visor', (0, -0.289, -0.631), (0.405, 0.16, 0.095), m['liner'], g, 0.038, (-0.22, 0, 0))
  stack = mount('Stack', (x, -0.359, -0.551), g)
  stack.rotation_euler.z = -0.172
  stack.rotation_euler.y = 0.153
  block('StackHousing', (0, -0.094, -0.057), (0.233, 0.36, 0.136), m['seat'], stack, 0.026, (-0.26, 0, 0))
  block('Fascia', (0, -0.091, 0.009), (0.214, 0.323, 0.042), m['dark'], stack, 0.015, (-0.26, 0, 0))
  for s in [-1, 1]:
    k = str(s)
    vent('CentreVent' + k, stack, m, 0.051 * s, 0.02, 0.006, 0.086, 0.05)
    lathe(
      'Paddle' + k,
      [(0, 0.001), (0, 0.026), (0.034, 0.025), (0.037, 0.023), (0.038, 0.001)],
      m['seal'],
      g,
      axis=2,
      center=(0.195 * s, -0.301, -0.541),
      steps=40,
    )
    for n in range(3):
      block(
        'Button' + k + str(n),
        (0.199 * s, -0.252 - 0.035 * n, -0.49),
        (0.025, 0.024, 0.037),
        m['trim'],
        g,
        0.009,
      )
  block('StackPanel', (0, -0.071, 0.04), (0.192, 0.085, 0.018), m['seal'], stack, 0.008)
  block('Digits', (0, -0.061, 0.052), (0.114, 0.015, 0.004), m['display'], stack, 0.001)
  block('Tape', (0, -0.158, 0.056), (0.181, 0.028, 0.015), m['liner'], stack, 0.006)
  for j, u in enumerate(steps(5, -0.076, 0.076)):
    block('Softkey' + str(j), (u, -0.096, 0.05), (0.026, 0.011, 0.009), m['trim'], stack, 0.003)
  vent('Starboard', g, m, 0.301, -0.326, -0.551, 0.125, 0.057)
  vent('PassengerPort', g, m, x - w + 0.111, -0.342, -0.51, 0.127, 0.057)
  block('Glovebox', (x - 0.334, -0.42, -0.593), (0.435, 0.151, 0.105), m['cloth'], g, 0.027)
  block('LatchPad', (x - 0.35, -0.396, -0.535), (0.137, 0.016, 0.017), m['dark'], g, 0.006)
