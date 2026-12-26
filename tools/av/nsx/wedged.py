"""Taper the tray so the reflector always stays below the painted surface."""

from kit import block, sheet, rail
from surface import steps


def device(p, k, m):
  lid = []
  for t in steps(19):
    z = -0.369 + 0.361 * t
    lid.append([(u, 0.207 * z - 0.004 * (u / 0.152) ** 2, z) for u in steps(19, 0.152, -0.152)])
  sheet('Lid' + k, lid, m['coat'], p)
  rail('Tip' + k, lid[0], 0.006, m['coat'], p)
  rail('FlexGasket' + k, lid[-1], 0.004, m['dark'], p)
  for s in (-1, 1):
    side = []
    for t in steps(16):
      z = -0.36 + 0.351 * t
      h = 0.209 * z - 0.006
      side.append(
        [
          (s * x, h - d, z)
          for x, d in [(0.151, 0), (0.15, 0.01), (0.147, 0.111 - 0.075 * t), (0.136, 0.115 - 0.072 * t)]
        ]
      )
    sheet('Cap' + k + str(s), side, m['seal'], p, flip=s > 0)
  block('BeamBox' + k, (0, -0.142, -0.287), (0.282, 0.092, 0.048), m['gasket'], p, 0.009, (-0.47, 0, 0))
  block(
    'MirrorRing' + k, (0, -0.139, -0.314), (0.279, 0.102, 0.025), m['reflector'], p, 0.009, (-0.47, 0, 0)
  )
  block('Head_' + k, (0, -0.145, -0.326), (0.254, 0.091, 0.018), m['head'], p, 0.006, (-0.47, 0, 0))
  for i in range(15):
    rail(
      'LensFlute' + k + str(i),
      [((i - 7) * 0.016, -0.15 + d, -0.338 - 0.51 * d) for d in [-0.035, 0.036]],
      0.0016,
      m['lens'],
      p,
      steps=7,
    )
