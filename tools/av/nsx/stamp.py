"""Pressed edge strips and a separate, rigid lining for each wall."""

import sys
from kit import sheet, block
from surface import curve
from .returning import wing as wing
from . import bezel, cheek


def point(rows, j, z, s, offset):
  path = curve([(row[j][2], *row[j][:2]) for row in rows if 0.32 < row[j][2] < 0.82])
  x, y = path(z)
  return x + s * offset, y, z


def edges(p, m, grid, k, intake):
  sign = 1 if k == 'R' else -1
  for i, line in enumerate(([r[0] for r in grid], grid[-1], [r[-1] for r in grid])):
    shape = []
    for x, y, z in line:
      seam = []
      for u, v in [(-0.005, -0.004), (-0.004, 0.001), (0, 0.004), (0.005, 0.003), (0.006, -0.002)]:
        if intake:
          seam.append((x + sign * v, y + (u if i != 1 else 0), z + (u if i == 1 else 0)))
        else:
          seam.append((x + sign * (u if i != 1 else 0), y + (u if i == 1 else 0), z + v))
      shape.append(seam)
    sheet(
      ('InletLip' if intake else 'CornerTrim') + k + str(i),
      shape,
      m['coat' if intake else 'seal'],
      p,
      wrap=True,
      smooth=False,
    )


def liner(p, m, x, k, wall):
  for i, s in enumerate([-1, 1]):
    block(
      'Wall' + k + str(i),
      (x + s * 0.17, 0.515, -1.825),
      (0.022, 0.134, 0.405),
      m['gasket'],
      p,
      0.009,
      (-0.206, 0, 0),
    )
  block('EndCap' + k, (x, 0.568, -1.616), (0.333, 0.148, 0.022), m['seal'], p, 0.007)


def reflect(*args):
  cheek.reflect(*args, finish=sys.modules[__name__])


def channel(*args):
  bezel.channel(*args, finish=sys.modules[__name__])
