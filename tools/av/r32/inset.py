"""Model cavities from their inner edges, then roll the perimeter outwards."""

from kit import block, material, rail, sheet
from surface import steps, mix, cubic


def lower(z):
  return 0.156 if z < 1.712 else 0.247 + 0.062 * (z - 1.712)


def refine(base, m):
  lens = material('Tint', 0x97ABBA, 0.094, 0.28)
  lens.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = 0.58
  lens.surface_render_method = 'BLENDED'
  for s, k in [(-1, 'L'), (1, 'R')]:
    for d, prefix in [(-1, 'Front'), (1, 'Rear')]:
      # Reinforce the sides with a fold under the corner. Give the tail a kick-up.
      h = 0.529 if d == -1 else 0.583
      sections = []
      for z, x in [
        (1.72, 0.859),
        (1.82, 0.855),
        (2.012, 0.842),
        (2.13, 0.811),
        (2.19, 0.773),
        (2.215, 0.68),
      ]:
        lo = lower(d * z)
        levels = [
          (-0.135, lo + 0.038),
          (-0.078, lo - 0.004),
          (-0.043, lo + 0.002),
          (-0.025, lo + 0.023),
          (-0.006, h - 0.117),
          (0.002, h - 0.09),
          (-0.002, h - 0.018),
          (-0.014, h - 0.006),
          (-0.088, h - 0.006),
        ]
        sections.append([(s * (x + a), y, z * d) for a, y in levels])
      rows = [[cubic([f[i] for f in sections], v) for i in range(9)] for v in steps(30)]
      sheet('Rolled' + prefix + k, rows, m['coat'], base, flip=d * s < 0)
      rail('Return' + prefix + k, [a[6] for a in rows], 0.007, m['seal'], base)
      rail('Lip' + prefix + k, [a[2] for a in rows], 0.008, m['trim'], base)
    # Elliptical bezels and a slightly smoked lens between raised weather seals.
    rows = []
    for v in steps(10):
      rows.append(
        [
          (
            s * (mix(0.324 + 0.047 * v, 0.692, u)),
            0.54 + v * (0.135 - 0.007 * u),
            -0.001 - 2.266 + 0.031 * u * u + 0.002 * (2 * v - 1) ** 2,
          )
          for u in steps(23)
        ]
      )
    sheet('Screen' + k, rows, lens, base, flip=s > 0)
    for j, edge in enumerate([rows[0], rows[-1], [row[0] for row in rows]]):
      rail('Bezel' + k + str(j), edge, 0.006, m['seal'], base)
    for i in range(4):
      rail('Prismatic' + k + str(i), rows[2 + i * 2], 0.0018, m['reflector'], base, steps=6)
    rows = []
    for t in steps(16):
      lo = 0.543 + 0.047 * t
      h = 0.117 * (1 - t * 0.765)
      rows.append(
        [
          (s * (0.74 + 0.11 * (1 - (1 - t) ** 2) - 0.014 * abs(2 * u - 1)), lo + h * u, -2.214 + 0.221 * t)
          for u in steps(6)
        ]
      )
    sheet('Amber' + k, rows, m['pin'], base, flip=s < 0)
    rail('Seal' + k, [r[-1] for r in rows], 0.006, m['gasket'], base)
    for y, mat in [(0.451, 'seal'), (0.443, 'rim')]:
      rail(
        'Flush' + k + mat,
        [(s * (0.796 - 0.164 * u), y, -2.161 - 0.102 * u) for u in steps(15)],
        0.0038,
        m[mat],
        base,
      )
    rail(
      'EdgeBand' + k,
      [
        (s * 0.789, 0.582, 2.166),
        (s * 0.736, 0.58, 2.184),
        (s * 0.642, 0.58, 2.204),
        (s * 0.532, 0.58, 2.22),
      ],
      0.0045,
      m['seal'],
      base,
    )
    block('Anchor' + k, (s * 0.459, 0.295, 2.218), (0.025, 0.021, 0.018), m['dark'], base, 0.005)
  block('RearApron', (0, 0.252, 2.14), (1.492, 0.067, 0.138), m['dark'], base, 0.026)
