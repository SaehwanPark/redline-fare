"""Deep centre tub, separate clamshell nose and quarter returns."""

from kit import block, sheet, rail
from panels import form as clothe


def form(body, spec, m):
  clothe(body, spec, m)
  for s in [-1, 1]:
    block('Tank' + str(s), (s * 0.448, -0.556, 0), (0.092, 0.566, 4.247), m['seal'], body, 0.038)
    for j, z in enumerate((-1.38, 1.32)):
      for end in [-1, 1]:
        block(
          f'Tie{j}_{s}_{end}',
          (s * 0.624, -0.541, z + end * 0.471),
          (0.49, 0.551, 0.183),
          m['black'],
          body,
          0.028,
        )
      block(f'Vent{j}_{s}', (s * 0.583, -0.624, z), (0.184, 0.072, 0.119), m['rim'], body, 0.025)
      rail(
        f'Lip{j}_{s}',
        [
          (s * 0.93, y, z + dz)
          for dz, y in [
            (-0.458, -0.655),
            (-0.408, -0.463),
            (-0.251, -0.308),
            (0.23, -0.308),
            (0.408, -0.463),
            (0.458, -0.655),
          ]
        ],
        0.025,
        m['coat'],
        body,
      )
      sheet(
        f'Pad{j}_{s}',
        [
          [(s * x, y, z + dz) for x in (0.43, 0.93)]
          for dz, y in [
            (-0.422, -0.807),
            (-0.41, -0.48),
            (-0.248, -0.295),
            (0.248, -0.295),
            (0.41, -0.48),
            (0.422, -0.807),
          ]
        ],
        m['seal'],
        body,
        flip=s > 0,
        smooth=False,
      )
    for edge, z in [('A', -0.794), ('B', 0.748)]:
      rail(
        'Cut' + edge + str(s),
        [(s * 0.904, y, z) for y in (-0.241, -0.453, -0.77)],
        0.005,
        m['seal'],
        body,
      )
    for label, z in [('F', -2.094), ('R', 2.053)]:
      block(
        'Clam' + label + str(s), (s * 0.821, -0.494, z), (0.136, 0.488, 0.284), m['coat'], body, 0.038
      )
