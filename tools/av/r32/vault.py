"""Independent inner arches and longitudinal spine."""

from math import sin, cos, pi
from kit import block, rail, sheet
from surface import steps


def floor(base, m):
  block('Spine', (0, 0.392, 0), (0.737, 0.337, 4.232), m['liner'], base, 0.052)
  for s, k in [(-1, 'L'), (1, 'R')]:
    for i, c in enumerate([-1.3075, 1.3075]):
      x = s * (0.418 if i == 0 else 0.557)
      rows = []
      for t in steps(68, 0, pi):
        z = c - 0.385 * cos(t)
        y = 0.344 + 0.383 * sin(t)
        rows.append([(x, 0.147, z), (x, y - 0.031, z), (x + s * 0.019, y, z), (s * 0.733, y, z)])
      sheet('Firewall' + k + str(i), rows, m['liner'], base, flip=s > 0)
      block(
        'SpringSeat' + k + str(i), (x + s * 0.019, 0.566, c), (0.032, 0.097, 0.142), m['dark'], base, 0.012
      )


def side(parent, m, x, s, key):
  line = [
    (x - s * dx, y, z)
    for dx, y, z in [
      (0.185, 0.146, -0.249),
      (0.138, 0.089, -0.374),
      (0.054, -0.146, -0.733),
      (0.016, -0.284, -0.932),
      (0.015, -0.394, -1.031),
    ]
  ]
  rail('Post' + key, line, 0.049, m['seat'], parent, steps=24)
  rail('Strip' + key, [(a - s * 0.042, b, c + 0.008) for a, b, c in line], 0.01, m['seal'], parent)
