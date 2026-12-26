"""Single drawn pressing with a folded brow and return along both sides."""

from kit import block, sheet, rail
from surface import steps


def device(p, k, m):
  rows = []
  for u in steps(21, 0.152, -0.152):
    row = []
    for z, h in [
      (-0.369, -0.107),
      (-0.372, -0.085),
      (-0.37, -0.078),
      (-0.363, -0.075),
      (-0.303, -0.061),
      (-0.163, -0.03),
      (-0.039, -0.007),
      (-0.011, -0.003),
      (-0.009, -0.011),
    ]:
      row.append((u, h - 0.0034 * (u / 0.153) ** 2, z + 0.005 * (u / 0.153) ** 4))
    rows.append(row)
  sheet('Lid' + k, rows, m['coat'], p, flip=True)
  for s in (-1, 1):
    rail('Bend' + k + str(s), rows[0 if s > 0 else -1], 0.0038, m['coat'], p)
    sheet(
      'Bucket' + k + str(s),
      [
        [(s * 0.147, y - 0.007, z), (s * 0.142, y - 0.091, z)] for x, y, z in rows[0 if s > 0 else -1][1:-1]
      ],
      m['gasket'],
      p,
      flip=s > 0,
    )
  block('Baffle' + k, (0, -0.153, -0.31), (0.282, 0.099, 0.048), m['seal'], p, 0.012, (-0.47, 0, 0))
  block('Head_' + k, (0, -0.163, -0.332), (0.255, 0.079, 0.023), m['head'], p, 0.007, (-0.47, 0, 0))
  for i in (-1, 1):
    x = i * 0.061
    block(
      'LiftFresnel' + k + str(i),
      (x, -0.168, -0.343),
      (0.107, 0.061, 0.007),
      m['lens'],
      p,
      0.002,
      (-0.47, 0, 0),
    )
    for j in range(7):
      a = x + 0.014 * (j - 3)
      rail(
        'TopPrism' + k + str(i) + str(j),
        [(a, -0.169 + t, -0.35 - 0.508 * t) for t in [-0.027, 0.029]],
        0.0015,
        m['reflector'],
        p,
      )
