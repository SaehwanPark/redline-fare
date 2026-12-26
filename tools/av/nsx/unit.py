"""Fold the upper skin into the cassette, with a moving return on each edge."""

from kit import block, rail, sheet, mount
from .shutter import wing as wing


def channel(p, m, rows, s, k, shoulder):
  gap = []
  for row in rows:
    if 0.528 < row[0][2] < 0.785:
      gap.append([(a + s * 0.002, b, c) for a, b, c in row[4:7]])
  sheet('DuctFace' + k, gap, m['liner'], p, flip=s < 0)
  rail('Edge' + k, [r[0] for r in gap] + gap[-1][1:] + [r[-1] for r in gap[-2::-1]], 0.007, m['coat'], p)
  shut = [row[1] for row in rows if -0.737 < row[1][-1] < 0.433]
  for j in range(2, 12):
    z = 0.431 + 0.009 * j
    x, y, _ = min(rows, key=lambda r: abs(r[1][-1] - z))[j]
    shut.append((x, y, z))
  rail('Joint' + k, shut, 0.0039, m['seal'], p)
  rail('Button' + k, [(s * 0.859, 0.696, 0.455), (s * 0.869, 0.698, 0.46)], 0.014, m['dark'], p)


def device(p, m):
  for s, k in [(-1, 'L'), (1, 'R')]:
    x = s * 0.57
    pivot = mount('Lift_' + k, (x, 0.642, -1.632), p)
    pivot['openRadians'] = 0.489
    # The deep tray turns up as a unit. Its vertical front face at full
    # lift is canted inwards in the parked position.
    block('Tray' + k, (0, -0.095, -0.17), (0.298, 0.126, 0.327), m['seal'], pivot, 0.019, (-0.187, 0, 0))
    block('Lid' + k, (0, -0.051, -0.192), (0.308, 0.029, 0.363), m['coat'], pivot, 0.013, (-0.207, 0, 0))
    block('Lip' + k, (0, -0.093, -0.363), (0.305, 0.044, 0.026), m['coat'], pivot, 0.01, (-0.226, 0, 0))
    block('Apron' + k, (0, -0.148, -0.334), (0.301, 0.102, 0.05), m['gasket'], pivot, 0.017, (-0.489, 0, 0))
    block('Head_' + k, (0, -0.15, -0.359), (0.25, 0.076, 0.016), m['head'], pivot, 0.006, (-0.489, 0, 0))
    for j in range(9):
      a = (j - 4) * 0.028
      rail(
        'Reed' + k + str(j),
        [(a, -0.145 + u, -0.368 - 0.522 * u) for u in [-0.037, 0.037]],
        0.0017,
        m['reflector'],
        pivot,
      )
    block('Well' + k, (x, 0.37, -1.79), (0.369, 0.046, 0.485), m['liner'], p, 0.007)
    for j, dx in enumerate([-0.172, 0.172]):
      block('Shaft' + k + str(j), (x + dx, 0.493, -1.798), (0.026, 0.166, 0.381), m['gasket'], p, 0.009)
      rail('Runner' + k + str(j), [(x + dx, 0.552, -2.039), (x + dx, 0.644, -1.61)], 0.009, m['coat'], p)
    block('HingeStrip' + k, (x, 0.642, -1.612), (0.353, 0.012, 0.014), m['gasket'], p, 0.005)
    block('CoverStop' + k, (x, 0.523, -2.073), (0.333, 0.067, 0.077), m['coat'], p, 0.017)
    block('Screen' + k + 'Lower', (x, 0.462, -2.052), (0.32, 0.165, 0.015), m['seal'], p, 0.004)
