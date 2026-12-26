"""Design from the glass volume, then hang a shell off the sill line."""

from kit import sheet, rail
from surface import curve, steps, mix, well, arc


def build(p, m):
  roof = curve(
    [
      (-1.17, 0.605, 0.712),
      (-0.97, 0.624, 0.784),
      (-0.374, 0.599, 1.113),
      (-0.129, 0.563, 1.169),
      (0.18, 0.549, 1.17),
      (0.431, 0.558, 1.132),
      (0.99, 0.628, 0.934),
      (1.453, 0.704, 0.79),
    ]
  )
  belt = curve(
    [
      (-2.121, 0.786, 0.527),
      (-1.817, 0.841, 0.612),
      (-1.335, 0.883, 0.708),
      (-0.857, 0.871, 0.731),
      (-0.188, 0.854, 0.739),
      (0.621, 0.874, 0.75),
      (1.283, 0.905, 0.802),
      (1.915, 0.869, 0.826),
      (2.133, 0.816, 0.792),
    ]
  )
  for s, k in [(-1, 'L'), (1, 'R')]:
    glass = []
    for z in steps(113, -1.16, 1.404):
      b, h = roof(z)
      w, y = belt(z)
      row = [
        (w - 0.059, y - 0.012),
        (b + 0.041, h - 0.068),
        (b, h - 0.024),
        (b * 0.84, h - 0.011),
        (b * 0.51, h - 0.003),
        (0, h),
      ]
      glass.append([(x * s, j, z) for x, j in row])
    sheet('Greenhouse' + k, glass, m['glass'], p, flip=s < 0)
    sheet(
      'Crown' + k,
      [[(x, y + 0.005, z) for x, y, z in row[2:]] for row in glass[41:70]],
      m['gloss'],
      p,
      flip=s < 0,
    )
    rail('ScreenFrame' + k, [(a[2][0], a[2][1], a[2][2]) for a in glass], 0.013, m['seal'], p)
    rail('Pillar' + k, [(s * 0.805, 0.741, 0.544), (s * 0.626, 1.116, 0.415)], 0.028, m['gloss'], p)
    shell = []
    for z in steps(282, -2.147, 2.121):
      w, y = belt(z)
      lower = well(z, [-1.265, 1.265], 0.344 if z < 0 else 0.369, 0.153, 0.31 if z < 0 else 0.328)
      r = [
        (w - 0.065, lower),
        (w - 0.023, mix(lower, y, 0.23)),
        (w - 0.007, mix(lower, y, 0.6)),
        (w, y - 0.041),
        (w - 0.018, y - 0.017),
        (w - 0.049, y),
        (w * 0.8, y - 0.017),
        (w * 0.56, y - 0.022),
        (0, y - 0.029),
      ]
      shell.append([(s * a, b, z) for a, b in r])
    sheet('Belt' + k, shell, m['coat'], p, flip=s < 0)
    for i, (c, r, h) in enumerate([(-1.265, 0.344, 0.31), (1.265, 0.369, 0.328)]):
      arc(c, s, r, h, lambda y, z: belt(z)[0] - 0.064, m['seal'], p, k + str(i))
    rail('Sill' + k, [(s * 0.839, 0.149, -0.878), (s * 0.854, 0.148, 0.872)], 0.029, m['coat'], p)
    inlet = [(s * 0.872, y, z) for y, z in [(0.33, 0.714), (0.321, 0.466), (0.596, 0.36), (0.617, 0.715)]]
    sheet('Intake' + k, [inlet[0:2], inlet[2:][::-1]], m['seal'], p, flip=s < 0)
    rail('DuctLip' + k, inlet, 0.019, m['coat'], p)
