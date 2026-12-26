"""Open continuous extrusions joined only at their ends."""

import sys
from bisect import bisect_right
from kit import rail, sheet
from surface import blend
from .returning import wing as wing
from . import bezel, cheek


def point(rows, j, z, s, offset):
  i = bisect_right(rows, z, key=lambda row: row[j][2])
  a, b = rows[i - 1][j], rows[i][j]
  x, y, _ = blend(a, b, (z - a[2]) / (b[2] - a[2]))
  return x + s * offset, y, z


def edges(p, m, grid, k, intake):
  for i, line in enumerate(([r[0] for r in grid], grid[-1], [r[-1] for r in grid])):
    name = ('DuctEdge' if intake else 'CheekEdge') + k + str(i)
    rail(name, line, 0.005 if intake else 0.004, m['coat' if intake else 'seal'], p, steps=14)


def liner(p, m, x, k, wall):
  sheet('Frame' + k, wall + [wall[0]], m['seal'], p, smooth=False)


def reflect(*args):
  cheek.reflect(*args, finish=sys.modules[__name__])


def channel(*args):
  bezel.channel(*args, finish=sys.modules[__name__])
