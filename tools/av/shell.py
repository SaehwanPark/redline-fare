"""A folded, double-skinned return from the fender into the tyre well."""

from math import pi, cos, sin
from kit import block, mesh, rail, sheet
from loft import form as press, blend


def form(body, spec, m):
  press(body, spec, m)
  for w in spec['wheels']:
    x, y, z = w['center']
    sign = 1 if x > 0 else -1
    label = w['label']
    # Fold the opening inward from the sill, with a back face inboard
    # of the entire steering sweep. Do not move the suspension to fit.
    margin = 0.4
    outline = (
      [(-margin, -0.182)]
      + [(-margin * cos(k * pi / 72), margin * sin(k * pi / 72)) for k in range(73)]
      + [(margin, -0.182)]
    )
    points = [(sign * 0.49, y + h, z + dz) for dz, h in outline]
    wall = [(0, k, k + 1) for k in range(1, len(points) - 1)]
    mesh('Wall_' + label, points, [f if sign > 0 else f[::-1] for f in wall], m['seal'], body)
    rows = [[(sign * width, y + h, z + dz) for width in (0.489, 0.714, 0.872)] for dz, h in outline]
    sheet('Cavity_' + label, rows, m['tread'], body, flip=sign > 0)
    row = [(sign * 0.886, y + 0.005 + h, z + dz) for dz, h in outline[1:-1]]
    rail('Gasket_' + label, row, 0.013, m['seal'], body)
    block('Beam_' + label, (sign * 0.561, y + 0.004, z), (0.21, 0.072, 0.094), m['rim'], body, 0.018)
  block('Floor', (0, -0.543, 0), (0.981, 0.511, 4.277), m['black'], body, 0.085)
  for s in [-1, 1]:
    # The shut line follows the changing shoulder radius and sill.
    levels = [
      (-0.047, 0.698),
      (-0.099, 0.712),
      (-0.241, 0.731),
      (-0.512, 0.688),
      (-0.701, 0.643),
      (-0.747, 0.594),
    ]
    for edge, profile in [
      (
        'A',
        [
          (-0.071, -0.777),
          (-0.106, -0.809),
          (-0.243, -0.832),
          (-0.498, -0.834),
          (-0.688, -0.812),
          (-0.75, -0.765),
        ],
      ),
      ('B', levels),
    ]:
      seam = []
      for y, z in profile:
        w = blend([(-0.89, 0.906), (-0.61, 0.891), (0, 0.89), (0.74, 0.912)], z)[0]
        seam.append((s * (w + 0.0007), y, z))
      rail('Shut' + edge + str(s), seam, 0.004, m['seal'], body)
    block('Skirt' + str(s), (s * 0.87, -0.815, -0.025), (0.125, 0.061, 1.759), m['black'], body, 0.021)
