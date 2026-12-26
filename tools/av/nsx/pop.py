"""Recessed swivel cassette. Gap between the fixed lip and its entire arc."""

from kit import sheet, block, rail, mount
from surface import steps


def cover(p, m, edit=None):
  for s, k in [(-1, 'L'), (1, 'R')]:
    x = s * 0.57
    pivot = mount('Lift_' + k, (x, 0.642, -1.629), p)
    pivot['openRadians'] = 0.468
    # Rotation about X lifts the -Z leading edge.
    lid = []
    for z in steps(21, -0.363, -0.008):
      lid.append(
        [
          (s * u, 0.206 * z - 0.006 * (u / 0.151) ** 2, z + 0.012 * abs(u / 0.151) ** 4)
          for u in steps(18, -0.151, 0.151)
        ]
      )
    sheet('Lid' + k, lid, m['coat'], pivot, flip=s > 0)
    block(
      'Cassette' + k, (0, -0.091, -0.172), (0.287, 0.088, 0.318), m['gasket'], pivot, 0.018, (-0.192, 0, 0)
    )
    block(
      'LightBrow' + k, (0, -0.082, -0.346), (0.305, 0.016, 0.03), m['coat'], pivot, 0.006, (-0.17, 0, 0)
    )
    block('Gaiter' + k, (0, -0.127, -0.318), (0.295, 0.107, 0.069), m['seal'], pivot, 0.01, (-0.468, 0, 0))
    block('Head_' + k, (0, -0.128, -0.347), (0.259, 0.083, 0.024), m['head'], pivot, 0.009, (-0.468, 0, 0))
    for i in range(12):
      dx = (i - 5.5) * 0.021
      rail(
        'Prism' + k + str(i),
        [(dx, -0.119 + u, -0.361 - 0.51 * u) for u in [-0.037, 0.037]],
        0.0016,
        m['lens'],
        pivot,
        steps=6,
      )
    if edit:
      edit.shield(p, m, pivot, x, s, k)
    block('Socket' + k, (x, 0.389, -1.826), (0.346, 0.026, 0.446), m['liner'], p, 0.005)
    for i, r in enumerate([-1, 1]):
      block(
        'Channel' + k + str(i), (x + r * 0.163, 0.486, -1.823), (0.012, 0.166, 0.426), m['seal'], p, 0.004
      )
    block('BackStop' + k, (x, 0.511, -1.604), (0.338, 0.239, 0.014), m['seal'], p, 0.006)
    block('FrontStop' + k, (x, 0.456, -2.044), (0.356, 0.141, 0.014), m['seal'], p, 0.006)
