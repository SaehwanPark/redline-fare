"""Independent panels hung between a sill datum and a single belt rail."""

from math import pi, sin, cos
from kit import rail, sheet
from surface import cubic, mix, steps, well, arc
from .glass import surround


def build(base, m, detail=None):
  # Each patch starts from the previous edge and ends at a panel reveal.
  marks = [
    (-2.172, 0.772, 0.68),
    (-1.74, 0.861, 0.737),
    (-1.29, 0.874, 0.77),
    (-0.784, 0.842, 0.82),
    (0.638, 0.843, 0.852),
    (1.32, 0.878, 0.894),
    (1.8, 0.855, 0.916),
    (2.174, 0.789, 0.89),
  ]
  centers = [-1.3075, 1.3075]

  def crown(z):
    for j, (a, b) in enumerate(zip(marks, marks[1:])):
      if z <= b[0]:
        t = min(1, max(0, (z - a[0]) / (b[0] - a[0])))
        widths = [0.017, 0.008, 0.011, -0.007, 0.008, 0.007, 0.008]
        return cubic(
          [
            a,
            (a[0], a[1] + (b[1] - a[1]) * 0.34 + widths[j], a[2] + (b[2] - a[2]) * 0.5),
            (b[0], b[1] + (a[1] - b[1]) * 0.34 + widths[j], b[2] + (a[2] - b[2]) * 0.06),
            b,
          ],
          t,
        )
    return marks[-1]

  def side(z, y):
    _, w, h = crown(z)
    t = max(0, min(1, (y - 0.144) / (h - 0.208)))
    return w - 0.014 - 0.031 * (1 - t) ** 2 + 0.012 * sin(t * pi)

  for s, tag in [(-1, 'L'), (1, 'R')]:
    for j, (a, b) in enumerate(zip(marks, marks[1:])):
      body = []
      lid = []
      for z in steps(74, a[0], b[0]):
        _, w, h = crown(z)
        edge = well(z, centers, 0.37, detail.lower(z) if detail else 0.151, 0.337)
        row = [mix(edge, h - 0.062, t) for t in steps(11)]
        row = [(side(z, y), y) for y in row]
        row += [
          (w - 0.01, h - 0.052),
          (w - 0.011, h - 0.032),
          (w - 0.025, h - 0.017),
          (w - 0.068, h - 0.009),
        ]
        body.append([(s * x, y, z) for x, y in row])
        net = [(w - 0.068, h - 0.009), (w - 0.202, h - 0.012), (0.5, h + 0.016), (0, h + 0.014)]
        lid.append([(s * x, y, z) for x, y in [cubic(net, t) for t in steps(17)]])
      sheet('Panel' + tag + str(j), body, m['coat'], base, flip=s < 0)
      sheet('Deck' + tag + str(j), lid, m['coat'], base, flip=s < 0)
      if j in (0, 1, 2, 6):
        rail('Reveal' + tag + str(j), [line[-1] for line in body], 0.003, m['seal'], base)
    for j, c in enumerate(centers):
      arc(c, s, 0.37, 0.337, lambda y, z: side(z, y), m['seal'], base, tag + str(j))
      lip = []
      for a in steps(54, 0, pi):
        ring = []
        for rad, offset in [(0.37, 0), (0.377, 0.01), (0.39, 0.007), (0.42, 0)]:
          z = c + rad * cos(a)
          y = 0.337 + rad * sin(a)
          ring.append((s * (side(z, y) + offset), y, z))
        lip.append(ring)
      sheet('PressedArch' + tag + str(j), lip, m['coat'], base, flip=s > 0)
    for z, key in ((-0.784, 'Hinge'), (0.638, 'Lock')):
      rail(
        key + tag,
        [(s * side(z, y), y, z) for y in steps(24, 0.215, crown(z)[2] - 0.049)],
        0.005,
        m['seal'],
        base,
      )
    for y, r, key, mat in [(0.39, 0.008, 'Accent', 'dark'), (0.228, 0.006, 'Bottom', 'seal')]:
      rail(key + tag, [(s * side(z, y), y, z) for z in steps(32, -0.91, 0.91)], r, m[mat], base)
    skirt = []
    for z in steps(36, -0.91, 0.91):
      _, w, h = crown(z)
      skirt.append(
        [
          (s * (w + x), y, z)
          for x, y in [(-0.071, 0.137), (0.005, 0.137), (0.01, 0.168), (-0.011, 0.192), (-0.048, 0.223)]
        ]
      )
    sheet('Sill' + tag, skirt, m['coat'], base, flip=s < 0)
  surround(base, m, lambda z: crown(z)[2], side)
