"""Sweep the outer quarter through the shoulder and roll the blade into it."""

from kit import block, mount, sheet
from surface import steps, curve
from .cheek import reflect as reflect


def wing(p, m):
  root = mount('Wing', parent=p)
  drift = curve(
    [
      (1.61, 0.823, 0.767, 0.804),
      (1.76, 0.862, 0.751, 0.83),
      (1.906, 0.928, 0.682, 0.827),
      (2.015, 0.964, 0.643, 0.831),
      (2.108, 0.961, 0.653, 0.838),
      (2.137, 0.898, 0.681, 0.83),
      (2.148, 0.851, 0.687, 0.822),
    ]
  )
  for s, k in [(-1, 'L'), (1, 'R')]:
    section = []
    for z in steps(69, 1.61, 2.148):
      y, b, a = drift(z)
      section.append(
        [
          (s * x, h, z)
          for x, h in [
            (b, 0.732),
            (b, 0.819),
            (b + 0.009, y - 0.009),
            (b + 0.021, y),
            (b + 0.045, y - 0.003),
            (0.5 * (b + a) + 0.017, 0.805 + (y - 0.805) * 0.89),
            (a - 0.037, 0.812),
            (a - 0.006, 0.778),
            (a, 0.696),
            (a - 0.021, 0.601),
            (a - 0.058, 0.567),
            (b, 0.575),
          ]
        ]
      )
    sheet('SweptPier' + k, section, m['coat'], root, wrap=True, flip=s < 0)
    block(
      'Capping' + k,
      (s * 0.752, 0.704, 2.09),
      (0.163, 0.23, 0.092),
      m['coat'],
      root,
      0.04,
      (0, s * -0.245, 0),
    )
    rows = []
    for u in steps(49):
      y = 0.972 - 0.014 * u**5
      rows.append(
        [
          (s * 0.695 * u, y + h, z - 0.056 * u**4)
          for z, h in [
            (1.95, -0.032),
            (1.981, -0.012),
            (2.051, 0),
            (2.149, 0.001),
            (2.185, -0.004),
            (2.191, -0.025),
            (2.187, -0.046),
            (2.156, -0.05),
            (2.033, -0.048),
            (1.966, -0.042),
          ]
        ]
      )
    sheet('Bridge' + k, rows, m['coat'], root, wrap=True, flip=s > 0)
  block('Flasher', (0, 0.949, 2.189), (0.606, 0.044, 0.029), m['lacquer'], root, 0.009)
  block('Bar', (0, 0.949, 2.202), (0.552, 0.023, 0.013), m['stop'], root, 0.005)
