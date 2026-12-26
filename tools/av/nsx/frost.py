"""A single moulded red and amber ribbon, with a raised triangular return."""

from kit import block, rail, sheet, mount
from surface import steps, mix


def reflect(p, m, s, k, lights):
  def skin(x, y):
    return (s * x, y, 2.219 - 0.104 * (x / 0.809) ** 4 - 0.061 * (y - 0.61))

  rows = []
  for f in steps(56):
    x = 0.65 + 0.161 * f
    h = 0.835 - 0.103 * f**1.7
    rows.append([skin(x, y) for y in steps(6, 0.612, h)])
  sheet('PrismReturn' + k, rows, m['lacquer'], p, flip=s > 0)
  rail('Reveal' + k, [r[-1] for r in rows], 0.007, m['seal'], p)
  lights('Brake_', 0.256, 0.654, 0.619, 0.723, 'stop', 0.005)
  lights('Signal_R', 0.663, 0.787, 0.62, 0.714, 'signal', 0.001)
  lights('Reverse_', 0.145, 0.245, 0.621, 0.703, 'reverse', 0.004)
  rail('SplitGlass' + k, [skin(0.126, y) for y in [0.611, 0.719, 0.762]], 0.004, m['trim'], p)
  for n in range(7):
    y = 0.62 + 0.014 * n
    rail(
      'Diffraction' + k + str(n),
      [(s * u, y, 2.226 - 0.093 * (u / 0.768) ** 4 - 0.082 * (y - 0.612)) for u in steps(26, 0.256, 0.653)],
      0.0011,
      m['lacquer'],
      p,
      steps=6,
    )
  block('Throat' + k, (s * 0.409, 0.195, 2.136), (0.044, 0.153, 0.174), m['seal'], p, 0.017)
  block('Skid' + k, (s * 0.196, 0.122, 2.062), (0.404, 0.042, 0.206), m['trim'], p, 0.012)


def wing(p, m):
  base = mount('Wing', (0, 0.814, 1.953), p)
  for s, k in [(-1, 'L'), (1, 'R')]:
    row = []
    for f in steps(53):
      x = 0.721 * f
      a = f**8
      rise = 0.165 - 0.019 * a
      row.append(
        [
          (s * x, rise + h, z - 0.071 * f**3)
          for h, z in [
            (-0.024, -0.119),
            (0.002, -0.09),
            (0.014, 0.037),
            (0.014, 0.193),
            (0.012, 0.221),
            (-0.021, 0.228),
            (-0.031, 0.207),
            (-0.038, 0.076),
          ]
        ]
      )
    sheet('Span' + k, row, m['coat'], base, wrap=True, flip=s > 0)
    panel = []
    for f in steps(29):
      y = mix(-0.043, 0.161, f)
      x = 0.724 - 0.118 * f
      z = 0.183 - 0.031 * f
      panel.append(
        [
          (s * (x + u), y, z + v)
          for u, v in [
            (-0.012, -0.28),
            (-0.023, -0.016),
            (-0.012, 0.005),
            (0.049, 0.004),
            (0.086, -0.047),
            (0.092, -0.226),
            (0.068, -0.391),
            (0.012, -0.368),
          ]
        ]
      )
    sheet('Plinth' + k, panel, m['coat'], base, flip=s < 0, wrap=True)
  block('WingGlass', (0, 0.163, 0.224), (0.568, 0.04, 0.021), m['lacquer'], base, 0.008)
  block('WingDiodes', (0, 0.163, 0.236), (0.527, 0.018, 0.009), m['stop'], base, 0.003)
