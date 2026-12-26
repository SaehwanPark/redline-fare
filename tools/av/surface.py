"""Body section and bezel primitives. World +Y is up, nose is at -Z."""

from bisect import bisect_right
from math import cos, pi, sin
from kit import mesh, sheet, rail


def steps(n, start=0, end=1):
  return [start + (end - start) * i / n for i in range(n + 1)]


def mix(a, b, t):
  return a + (b - a) * t


def blend(a, b, t):
  return tuple(mix(x, y, t) for x, y in zip(a, b))


def cubic(points, t):
  if len(points) == 1:
    return points[0]
  row = [blend(a, b, t) for a, b in zip(points, points[1:])]
  return cubic(row, t)


def curve(knots):
  # Shape preserving cubic interpolation avoids ridges on shallow crowns.
  zs = [p[0] for p in knots]

  def axis(values):
    d = [(b - a) / (y - x) for a, b, x, y in zip(values, values[1:], zs, zs[1:])]
    m = [d[0]] + [2 * a * b / (a + b) if a * b > 0 else 0 for a, b in zip(d, d[1:])] + [d[-1]]
    return values, m

  cols = [axis(c) for c in list(zip(*knots))[1:]]

  def at(z):
    i = min(len(zs) - 2, max(0, bisect_right(zs, z) - 1))
    h = zs[i + 1] - zs[i]
    u = min(1, max(0, (z - zs[i]) / h))
    return tuple(
      mix(a[i], a[i + 1], u * u * (3 - 2 * u)) + h * u * (1 - u) * ((1 - u) * m[i] - u * m[i + 1])
      for a, m in cols
    )

  return at


def well(z, centers, r, floor, axle):
  d = min(abs(z - c) for c in centers)
  if d < r:
    return axle + (r * r - d * d) ** 0.5
  return mix(axle, floor, min(1, (d - r) / 0.023))


def arc(center, s, radius, axle, width, mat, parent, label, depth=0.279):
  points = [(axle + radius * sin(t), center - radius * cos(t)) for t in steps(68, 0, pi)]
  points = [(0.138, center - radius - 0.022)] + points + [(0.138, center + radius + 0.022)]
  edge = [(s * width(y, z), y, z) for y, z in points]
  sheet('Liner' + label, [[(x, y, z), (x - s * depth, y, z)] for x, y, z in edge], mat, parent, flip=s > 0)
  rail('Arch' + label, edge, 0.006, mat, parent)


def window(name, outline, mat, parent, reverse=False):
  n = len(outline)
  middle = tuple(sum(a) / n for a in zip(*outline))
  faces = [(n, i, (i + 1) % n) for i in range(n)]
  if reverse:
    faces = [f[::-1] for f in faces]
  mesh(name, [*outline, middle], faces, mat, parent, smooth=True)


def stripe(name, section, tint, parent, along_z=True, flip=False, samples=40):
  rows = [[(v, y, x) if along_z else (x, y, v) for x, y in section(v)] for v in steps(samples)]
  sheet(name, rows, tint, parent, flip=flip)
