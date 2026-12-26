"""Rear sections first. A trapezoidal C-pillar dies into the haunch."""

from kit import block, rail, sheet
from surface import arc, blend, cubic, steps, well


def build(base, m):
  centers = [-1.3075, 1.3075]
  # X/Y control sections in metres, from the rear face towards the nose.
  deck = [
    (2.207, 0.808, 0.911, 0.779),
    (1.77, 0.872, 0.938, 0.772),
    (1.184, 0.883, 0.944, 0.738),
    (0.562, 0.846, 0.884, 0.755),
  ]
  doors = [
    deck[-1],
    (0.194, 0.835, 0.853, 0.769),
    (-0.39, 0.804, 0.821, 0.751),
    (-0.93, 0.855, 0.827, 0.752),
  ]
  front = [
    doors[-1],
    (-1.19, 0.896, 0.807, 0.723),
    (-1.93, 0.863, 0.74, 0.709),
    (-2.21, 0.752, 0.681, 0.696),
  ]
  parts = []
  for band in [deck, doors, front]:
    parts += [cubic(band, t) for t in steps(88)[:-1]]
  parts.append(front[-1])
  for s, tag in [(-1, 'L'), (1, 'R')]:
    rows = []
    for z, w, h, c in parts:
      floor = well(z, centers, 0.374, 0.148, 0.331)
      row = [
        (w - 0.024, floor),
        (w - 0.018, (h + floor) * 0.5 - 0.015),
        (w, h - 0.096),
        (w - 0.002, h - 0.066),
        (w - 0.018, h - 0.029),
        (c, h - 0.012),
        (c - 0.028, h - 0.014),
        (0.45, h - 0.006),
        (0, h),
      ]
      rows.append([(s * x, y, z) for x, y in row])
    sheet('Press' + tag, rows, m['coat'], base, flip=s > 0)
    rail('Edge' + tag, [r[3] for r in rows], 0.005, m['rim'], base)
    block('Skirt' + tag, (s * 0.812, 0.16, 0), (0.086, 0.066, 1.809), m['coat'], base, 0.016)
    for j, c in enumerate(centers):

      def width(y, z):
        return min(parts, key=lambda v: abs(v[0] - z))[1] - 0.022

      arc(c, s, 0.374, 0.331, width, m['seal'], base, tag + str(j))
  # Cabin rings join the inclined backlight, crown and windshield.
  a = [(0.73, 0.901, 1.657), (0.683, 1.039, 1.35), (0.64, 1.228, 0.91), (0.591, 1.29, 0.709)]
  b = [a[-1], (0.596, 1.326, 0.554), (0.618, 1.318, 0.071), (0.599, 1.275, -0.109)]
  c = [b[-1], (0.653, 1.206, -0.329), (0.705, 0.959, -0.721), (0.73, 0.792, -0.958)]
  for i, segment in enumerate([a, b, c]):
    rows = []
    for t in steps(32):
      w, h, z = cubic(segment, t)
      rows.append(
        [(u * w, h + 0.029 * (1 - u * u), z + (0.04 - i * 0.04) * (1 - u * u)) for u in steps(22, -1, 1)]
      )
    sheet('Hoop' + str(i), rows, m['coat' if i == 1 else 'glass'], base)
  for s, tag in [(-1, 'L'), (1, 'R')]:
    for i, (segment, start, end, key) in enumerate(
      [
        (a, (0.732, 0.884, 1.657), (0.763, 0.851, 1.07), 'coat'),
        (b, (0.763, 0.851, 1.07), (0.764, 0.794, -0.159), 'glass'),
        (c, (0.764, 0.794, -0.159), (0.73, 0.776, -0.958), 'glass'),
      ]
    ):
      rows = []
      for t in steps(21):
        line = [blend(start, end, t), cubic(segment, t)]
        rows.append([(s * x, y, z) for x, y, z in line])
      sheet('Quarter' + tag + str(i), rows, m[key], base, flip=s > 0)
      rail('Frame' + tag + str(i), [r[1] for r in rows], 0.018 if i == 1 else 0.032, m['coat'], base)
      rail('Weatherstrip' + tag + str(i), [r[0] for r in rows], 0.023, m['seal'], base)
    rail('Post' + tag, [(s * 0.765, 0.82, 0.54), (s * 0.61, 1.309, 0.47)], 0.042, m['gloss'], base)
    rail('Bridge' + tag, [(s * 0.678, 0.893, 2.027), (s * 0.701, 1.069, 2.042)], 0.049, m['coat'], base)
  block('Spoiler', (0, 1.058, 2.066), (1.502, 0.06, 0.221), m['coat'], base, 0.026, (-0.07, 0, 0))
