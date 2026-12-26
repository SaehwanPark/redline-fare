"""Horizontal pad and floating angular cluster on a three-level centre stack."""

from kit import block, rail
from surface import steps
from interior import gauges, vent


def panel(spec, group, m, center, half):
  block(
    'DashCap', (center, -0.37, -0.827), (half * 2, 0.162, 0.478), m['seat'], group, 0.048, (-0.03, 0, 0)
  )
  block('TopOfGlovebox', (center - 0.377, -0.405, -0.638), (0.485, 0.178, 0.133), m['cloth'], group, 0.024)
  block('LowerDash', (center, -0.54, -0.728), (half * 1.96, 0.231, 0.202), m['liner'], group, 0.034)
  block('Binnacle', (0, -0.293, -0.63), (0.399, 0.168, 0.107), m['seal'], group, 0.03, (-0.19, 0, 0))
  block('Shade', (0, -0.218, -0.631), (0.424, 0.033, 0.218), m['seat'], group, 0.016, (-0.18, 0, 0))
  for s in [-1, 1]:
    block('Edging' + str(s), (s * 0.19, -0.303, -0.575), (0.026, 0.135, 0.102), m['trim'], group, 0.011)
    block('Stalk' + str(s), (s * 0.152, -0.342, -0.478), (0.164, 0.018, 0.018), m['seal'], group, 0.008)
    block('Tip' + str(s), (s * 0.208, -0.34, -0.472), (0.054, 0.023, 0.028), m['dark'], group, 0.009)
  rail(
    'Line',
    [(x, -0.341, -0.581) for x in steps(16, center - half, center + half)],
    0.003,
    m['stitch'],
    group,
  )
  block('Panel', (center, -0.467, -0.598), (0.233, 0.321, 0.096), m['dark'], group, 0.016)
  block('ConsoleTop', (center, -0.334, -0.575), (0.261, 0.082, 0.146), m['seal'], group, 0.024)
  for j in [-1, 1]:
    vent('Upper' + str(j), group, m, center + 0.06 * j, -0.337, -0.516, 0.103, 0.053)
  gauges(group, m, center, -0.42, -0.546)
  vent('Driver', group, m, 0.301, -0.336, -0.6, 0.136, 0.054)
  vent('Passenger', group, m, center - half + 0.132, -0.336, -0.6, 0.149, 0.054)
