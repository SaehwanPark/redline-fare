"""Bond a distinct shoulder cap to the outside of a recessed casing."""

from kit import block, rail, sheet
from surface import steps
from .cheek import reflect as reflect, wing as bow


def wing(p, m):
  bow(p, m)
  for s, k in [(-1, 'L'), (1, 'R')]:
    block(
      'ShoulderCap' + k,
      (s * 0.734, 0.74, 2.059),
      (0.213, 0.198, 0.203),
      m['coat'],
      p,
      0.048,
      (0, s * 0.255, 0),
    )
    block(
      'CornerSeal' + k,
      (s * 0.795, 0.694, 2.08),
      (0.108, 0.213, 0.125),
      m['coat'],
      p,
      0.037,
      (0, s * 0.331, 0),
    )
    strip = []
    for t in steps(27):
      x = 0.824 - 0.151 * t
      y = 0.648 + 0.264 * t - 0.036 * t * t
      z = 2.107 + 0.046 * t
      strip.append(
        [
          (s * (x + u), y + h, z + d)
          for u, h, d in [
            (0, 0, 0),
            (0.009, 0, -0.012),
            (0.024, 0.001, -0.053),
            (0.026, -0.004, -0.13),
            (-0.021, 0.003, -0.119),
            (-0.019, 0, 0),
          ]
        ]
      )
    sheet('OuterCap' + k, strip, m['coat'], p, wrap=True, flip=s > 0)
    rail('ReturnLine' + k, [r[0] for r in strip], 0.004, m['dark'], p)
