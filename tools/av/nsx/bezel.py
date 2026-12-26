"""A fixed four-sided bezel, recessed reflector and no moving side trim."""

from kit import block, rail, sheet, mount
from surface import steps, mix
from .shutter import wing as wing


def channel(p, m, rows, s, k, shoulder, finish=None):
  # Sample the throat along the fold. Ease the lower corner inwards to
  # preserve the narrow triangle where the door meets the sill.
  def sample(j, z, offset):
    if finish:
      return finish.point(rows, j, z, s, offset)
    r = min(rows, key=lambda r: abs(r[j][2] - z))[j]
    return (r[0] + s * offset, r[1], r[2])

  grille = []
  for f in steps(19):
    grille.append(
      [sample(j, mix(0.526 + 0.033 * (j - 4), 0.715 + 0.027 * (j - 4), f), 0.008) for j in range(3, 7)]
    )
  sheet('Vent' + k, grille, m['gasket'], p, flip=s < 0)
  if finish:
    finish.edges(p, m, grille, k, True)
  else:
    rail(
      'Chamfer' + k,
      [r[0] for r in grille] + grille[-1][1:] + [r[-1] for r in grille[-2::-1]],
      0.009,
      m['coat'],
      p,
    )
  rail(
    'Door' + k,
    [r[1] for r in rows if -0.75 < r[1][2] < 0.339]
    + [sample(j, 0.366 + 0.012 * j, 0.002) for j in range(1, 12)],
    0.0033,
    m['seal'],
    p,
  )
  block('Grip' + k, (s * 0.855, 0.703, 0.444), (0.027, 0.047, 0.047), m['dark'], p, 0.013)


def device(p, m, assembly=None, finish=None):
  for s, k in [(-1, 'L'), (1, 'R')]:
    x = s * 0.57
    # The upper boundary is a continuous closed rebate. Open space stays
    # wider than the housing, including where the blade swings furthest.
    wall = []
    for u, t in [
      (-0.18, -0.421),
      (-0.159, -0.421),
      (-0.159, 0.005),
      (0.159, 0.005),
      (0.159, -0.421),
      (0.182, -0.421),
      (0.182, 0.022),
      (-0.18, 0.022),
    ]:
      wall.append([(x + u, 0.643 + 0.21 * t + d, -1.63 + t) for d in [-0.146, -0.001, 0.002]])
    if finish:
      finish.liner(p, m, x, k, wall)
    else:
      sheet('Frame' + k, wall, m['seal'], p, wrap=True)
    for j, dx in enumerate([-0.17, 0.17]):
      block(
        'Collar' + k + str(j),
        (x + dx, 0.592, -1.827),
        (0.019, 0.022, 0.421),
        m['coat'],
        p,
        0.007,
        (-0.205, 0, 0),
      )
    block('Stop' + k, (x, 0.517, -2.046), (0.355, 0.094, 0.049), m['coat'], p, 0.021)
    block('Base' + k, (x, 0.377, -1.807), (0.358, 0.047, 0.476), m['liner'], p, 0.021)
    block('HeaderStop' + k, (x, 0.64, -1.612), (0.353, 0.018, 0.027), m['coat'], p, 0.007)
    pivot = mount('Lift_' + k, (x, 0.642, -1.63), p)
    pivot['openRadians'] = 0.47
    if assembly:
      assembly(pivot, k, m)
      continue
    cover = []
    for t in steps(19):
      z = -0.365 + 0.353 * t
      cover.append([(u, 0.207 * z - 0.005 * (u / 0.15) ** 2, z) for u in steps(15, 0.152, -0.152)])
    sheet('Lid' + k, cover, m['coat'], pivot)
    for j, dx in enumerate([-0.142, 0.142]):
      block(
        'Swivel' + k + str(j),
        (dx, -0.098, -0.171),
        (0.021, 0.127, 0.33),
        m['gasket'],
        pivot,
        0.008,
        (-0.209, 0, 0),
      )
    block('Lip' + k, (0, -0.086, -0.357), (0.3, 0.025, 0.025), m['coat'], pivot, 0.009, (-0.21, 0, 0))
    block('Cowl' + k, (0, -0.122, -0.29), (0.281, 0.151, 0.076), m['seal'], pivot, 0.013, (-0.47, 0, 0))
    block('Head_' + k, (0, -0.147, -0.331), (0.247, 0.093, 0.028), m['head'], pivot, 0.011, (-0.47, 0, 0))
    for i in range(14):
      rail(
        'Ridge' + k + str(i),
        [((i - 6.5) * 0.017, -0.142 + j, -0.35 - 0.512 * j) for j in [-0.042, 0.042]],
        0.0017,
        m['lens'],
        pivot,
        steps=6,
      )
