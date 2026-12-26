"""Side elevation first. The waist rises continuously into the rear deck."""

from kit import block, rail, sheet
from surface import arc, curve, mix, steps, well


def build(base, m):
  top = curve(
    [
      (-2.21, 0.687, 0.752),
      (-1.87, 0.746, 0.833),
      (-1.2, 0.794, 0.861),
      (-0.75, 0.807, 0.835),
      (0.29, 0.839, 0.824),
      (1.21, 0.888, 0.878),
      (1.81, 0.921, 0.846),
      (2.203, 0.893, 0.781),
    ]
  )
  centers = [-1.3075, 1.3075]

  def section(z):
    peak, w = top(z)
    y = well(z, centers, 0.376, 0.141, 0.321)
    return [
      (w - 0.047, y),
      (w - 0.014, mix(y, peak, 0.18)),
      (w, mix(y, peak, 0.63)),
      (w - 0.003, peak - 0.058),
      (w - 0.033, peak - 0.024),
      (0.727, peak),
      (0.42, peak + 0.008),
      (0, peak + 0.013),
    ]

  zs = steps(254, -2.21, 2.203)
  for s, tag in [(-1, 'L'), (1, 'R')]:
    sheet('Ribbon' + tag, [[(s * x, y, z) for x, y in section(z)] for z in zs], m['coat'], base, flip=s < 0)
    rail(
      'Waist' + tag, [(s * (top(z)[1] - 0.006), top(z)[0] - 0.06, z) for z in zs], 0.006, m['dark'], base
    )
    for j, c in enumerate(centers):
      arc(c, s, 0.376, 0.321, lambda y, z: top(z)[1] - 0.045, m['seal'], base, tag + str(j))
    block('Sill' + tag, (s * 0.802, 0.168, 0), (0.073, 0.097, 1.80), m['coat'], base, 0.017)
  # The glasshouse sits on the visually continuous shoulder.
  spine = [
    (-0.861, 0.813, 0.749),
    (-0.686, 0.932, 0.709),
    (-0.231, 1.236, 0.61),
    (-0.09, 1.301, 0.59),
    (0.45, 1.313, 0.589),
    (0.782, 1.283, 0.60),
    (1.05, 1.174, 0.647),
    (1.612, 0.899, 0.72),
  ]
  c = curve(spine)
  for j, (z0, z1, mat) in enumerate(
    [(-0.861, -0.16, 'glass'), (-0.16, 0.792, 'coat'), (0.792, 1.612, 'glass')]
  ):
    sheet(
      'Top' + str(j),
      [
        [(v * c(z)[1], c(z)[0] + 0.027 * (1 - v * v), z) for v in steps(18, -1, 1)]
        for z in steps(24, z0, z1)
      ],
      m[mat],
      base,
      flip=True,
    )
  for s, tag in [(-1, 'L'), (1, 'R')]:

    def rim(z):
      return (s * c(z)[1], c(z)[0], z)

    belt = lambda z: (s * 0.735, top(z)[0] - 0.009, z)
    for j, (z0, z1, z2, z3, mat) in enumerate(
      [
        (-0.861, -0.833, -0.861, -0.69, 'coat'),
        (-0.833, 0.504, -0.69, 0.56, 'glass'),
        (0.504, 0.589, 0.56, 0.629, 'gloss'),
        (0.589, 0.76, 0.629, 1.17, 'glass'),
        (0.76, 1.612, 1.17, 1.612, 'coat'),
      ]
    ):
      rows = [[belt(mix(z2, z3, t)), rim(mix(z0, z1, t))] for t in steps(24)]
      sheet('Pillar' + tag + str(j), rows, m[mat], base, flip=s < 0)
    rail('Trim' + tag, [rim(z) for z in steps(50, -0.83, 1.598)], 0.023, m['coat'], base)
  block('Horizon', (0, 1.012, 2.077), (1.507, 0.057, 0.183), m['coat'], base, 0.021)
  for s in [-1, 1]:
    block('Support' + str(s), (s * 0.672, 0.947, 2.063), (0.056, 0.155, 0.17), m['coat'], base, 0.018)
