"""Longitudinal loft through the coupe shoulder, waist fold and rolled sill."""

from math import cos, pi, exp, sqrt
from kit import rail, sheet
from surface import curve, mix, steps, well, arc
from .glass import surround


def build(base, m):
  # Cross sections in order from the front valance to the rear face.
  span = curve(
    [
      (-2.172, 0.776, 0.682, 0.027),
      (-2.089, 0.82, 0.696, 0.017),
      (-1.88, 0.843, 0.727, 0.011),
      (-1.48, 0.871, 0.763, 0.002),
      (-1.31, 0.873, 0.786, 0),
      (-1.056, 0.862, 0.806, 0.008),
      (-0.808, 0.84, 0.817, 0.011),
      (-0.36, 0.834, 0.826, 0.013),
      (0.25, 0.837, 0.845, 0.014),
      (0.712, 0.855, 0.868, 0.012),
      (1.25, 0.8775, 0.899, 0.004),
      (1.51, 0.875, 0.914, 0.006),
      (1.82, 0.858, 0.919, 0.01),
      (2.078, 0.829, 0.91, 0.014),
      (2.174, 0.788, 0.891, 0.021),
    ]
  )
  centers = [-1.3075, 1.3075]

  def top(z):
    return span(z)[1]

  def side(z, y):
    w, h, under = span(z)
    # The rounded wheel lip is carried past the upper shoulder.
    arch = min(abs(z - c) for c in centers)
    lift = min(1, max(0, (y - 0.16) / (h - 0.255)))
    inset = (0.064 + under) * (1 - lift) ** 2 + 0.009 * lift
    ring = sqrt(arch * arch + max(y - 0.32, 0) ** 2)
    flare = exp(-(((ring - 0.394) / 0.043) ** 2))
    return w - inset * (1 - flare) - max(0, y - h + 0.067) * 0.115

  def section(z):
    w, h, under = span(z)
    y = well(z, centers, 0.377, 0.141, 0.32)
    railY = h - 0.075
    row = []
    for k in steps(13):
      v = mix(y, railY, k)
      row.append((side(z, v), v))
    row += [
      (w - 0.012, h - 0.069),
      (w - 0.009, h - 0.06),
      (w - 0.009, h - 0.047),
      (w - 0.016, h - 0.033),
      (w - 0.035, h - 0.016),
      (w - 0.064, h - 0.008),
    ]
    # A narrow gutter separates the hood from each front fender.
    cut = min(w - 0.073, 0.638 + 0.092 * max(0, min(1, (z + 2.1) / 1.17)))
    ridge = 0.012 * min(1, max(0, (-z - 0.82) * 5))
    row += [
      (cut, h - 0.007),
      (cut - 0.009, h - 0.006 - ridge * 0.38),
      (cut - 0.016, h - 0.006),
      (cut - 0.08, h - 0.004),
      (0.45, h + 0.004),
      (0.25, h + 0.008),
      (0, h + 0.01),
    ]
    return row

  zs = steps(316, -2.172, 2.174)
  for c in centers:
    zs += [c - 0.377 * cos(t) for t in steps(66, 0, pi)]
    zs += [c + s * x for s in (-1, 1) for x in (0.378, 0.383, 0.392, 0.399, 0.402)]
  zs = sorted(set(round(z, 6) for z in zs))
  for s, tag in [(-1, 'L'), (1, 'R')]:
    rows = [[(s * x, y, z) for x, y in section(z)] for z in zs]
    sheet('Flank' + tag, rows, m['coat'], base, flip=s < 0)
    for j, c in enumerate(centers):
      arc(c, s, 0.377, 0.32, lambda y, z: side(z, y) - 0.004, m['liner'], base, tag + str(j))
    rail(
      'Moulding' + tag,
      [(s * (side(z, 0.366) + 0.003), 0.366, z) for z in steps(60, -0.897, 0.897)],
      0.012,
      m['dark'],
      base,
    )
    rail(
      'Rub' + tag,
      [(s * (side(z, 0.375) + 0.004), 0.375, z) for z in steps(60, -0.897, 0.897)],
      0.0032,
      m['rim'],
      base,
    )
    rows = []
    for z in steps(52, -0.904, 0.902):
      w = span(z)[0]
      rows.append(
        [
          (s * (w - 0.074), 0.132, z),
          (s * (w - 0.02), 0.142, z),
          (s * w, 0.169, z),
          (s * (w - 0.007), 0.193, z),
          (s * (w - 0.027), 0.218, z),
          (s * (w - 0.063), 0.236, z),
        ]
      )
    sheet('SideSkirt' + tag, rows, m['coat'], base, flip=s < 0)
    rail(
      'Fold' + tag,
      [(s * (span(z)[0] - 0.012), 0.155, z) for z in steps(64, -0.90, 0.90)],
      0.005,
      m['seal'],
      base,
    )

    def cutline(name, path):
      rail(name + tag, [(s * (side(z, y) + 0.001), y, z) for z, y in path], 0.0039, m['gasket'], base)

    cutline(
      'Door',
      [(-0.732, mix(0.793, 0.247, t)) for t in steps(16)]
      + [(-0.717, 0.221), (-0.679, 0.211)]
      + [(z, 0.212) for z in steps(27, -0.657, 0.594)]
      + [(0.646, 0.226), (0.678, 0.274)]
      + [(mix(0.68, 0.638, t), mix(0.29, 0.817, t)) for t in steps(18)],
    )
    rail(
      'BonnetEdge' + tag,
      [
        (
          s * (min(span(z)[0] - 0.073, 0.638 + 0.092 * max(0, min(1, (z + 2.1) / 1.17))) - 0.008),
          top(z) - 0.005,
          z,
        )
        for z in steps(30, -2.167, -0.829)
      ],
      0.0037,
      m['seal'],
      base,
    )
    rail(
      'TrunkEdge' + tag,
      [(s * (span(z)[0] - 0.077), top(z) - 0.007, z) for z in steps(30, 1.522, 2.17)],
      0.0037,
      m['seal'],
      base,
    )
  surround(base, m, top, side)
