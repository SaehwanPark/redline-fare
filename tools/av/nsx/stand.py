"""Short rear stanchions; a continuous raised lens bezel seals the front."""

from kit import block, rail, sheet
from surface import steps


def device(p, k, m):
  rows = []
  for x in steps(26, -0.152, 0.152):
    rows.append(
      [
        (x, y - (x / 0.152) ** 4 * 0.004, z)
        for y, z in [
          (-0.093, -0.36),
          (-0.085, -0.369),
          (-0.078, -0.367),
          (-0.071, -0.348),
          (-0.029, -0.137),
          (-0.004, -0.012),
          (-0.009, -0.009),
        ]
      ]
    )
  sheet('Lid' + k, rows, m['coat'], p)
  for s in (-1, 1):
    block(
      'Stand' + k + str(s),
      (s * 0.139, -0.105, -0.161),
      (0.021, 0.117, 0.265),
      m['seal'],
      p,
      0.009,
      (-0.213, 0, 0),
    )
  block('LiftShell' + k, (0, -0.133, -0.301), (0.297, 0.131, 0.039), m['seal'], p, 0.015, (-0.47, 0, 0))
  block('Head_' + k, (0, -0.141, -0.324), (0.254, 0.083, 0.014), m['head'], p, 0.006, (-0.47, 0, 0))
  for j in range(7):
    y = (j - 3) * 0.01
    rail(
      'Scribe' + k + str(j),
      [(x, y - 0.145, -0.335 - 0.51 * y) for x in [-0.114, 0.115]],
      0.0012,
      m['lens'],
      p,
    )
  rail('Split' + k, [(0, -0.18, -0.316), (0, -0.107, -0.355)], 0.003, m['trim'], p)
