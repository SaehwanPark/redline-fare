"""Independent cheek lenses fit below the two feet of a swept airfoil."""

from kit import block, rail, sheet, mount
from surface import curve, steps, mix


def reflect(p, m, s, k, lights, finish=None):
  lights('Brake_', 0.249, 0.665, 0.621, 0.707, 'stop', 0.003)
  lights('Signal_R', 0.676, 0.8, 0.632, 0.712, 'signal', 0.007)
  lights('Reverse_', 0.142, 0.235, 0.625, 0.706, 'reverse', 0.003)
  for x in [0.136, 0.242, 0.67]:
    rail(
      'Divider' + k + str(x),
      [(s * x, y, 2.222 - 0.093 * (x / 0.768) ** 4 - 0.082 * (y - 0.61)) for y in steps(5, 0.612, 0.721)],
      0.004,
      m['dark'],
      p,
    )
  ribs = []
  for f in steps(26):
    xl = 0.675 + 0.018 * f
    xr = 0.809 - 0.086 * f
    y = 0.717 + 0.11 * f
    ribs.append([(s * u, y, 2.212 - 0.08 * (u / 0.776) ** 3) for u in steps(16, xl, xr)])
  sheet('CornerGlass' + k, ribs, m['lacquer'], p, flip=s < 0)
  if finish:
    finish.edges(p, m, ribs, k, False)
  else:
    rail(
      'ChamferGlass' + k,
      [r[0] for r in ribs] + ribs[-1][1:] + [r[-1] for r in ribs[::-1][1:]],
      0.007,
      m['seal'],
      p,
    )
  for j in range(14):
    x = 0.265 + 0.0285 * j
    rail(
      'GlassRib' + k + str(j),
      [(s * x, y, 2.223 - 0.093 * (x / 0.768) ** 4 - 0.082 * (y - 0.612)) for y in [0.624, 0.701]],
      0.0013,
      m['lacquer'],
      p,
      steps=6,
    )
  block('Strake' + k, (s * 0.442, 0.169, 2.115), (0.057, 0.163, 0.164), m['gasket'], p, 0.019)
  for j in range(4):
    block(
      'Slat' + k + str(j),
      (s * 0.217, 0.129 + 0.029 * j, 2.15),
      (0.434, 0.012, 0.072),
      m['gasket'],
      p,
      0.004,
    )
  block('BackLip' + k, (s * 0.22, 0.104, 2.042), (0.451, 0.041, 0.234), m['trim'], p, 0.012)


def wing(p, m):
  base = mount('Wing', (0, 0.809, 1.913), p)
  post = curve(
    [
      (-0.38, 0.805, 0.003),
      (-0.23, 0.777, 0.036),
      (-0.061, 0.736, 0.121),
      (0.047, 0.685, 0.153),
      (0.209, 0.659, 0.143),
      (0.243, 0.684, 0.087),
    ]
  )
  for s, k in [(-1, 'L'), (1, 'R')]:
    support = []
    for z in steps(61, -0.38, 0.243):
      x, y = post(z)
      w = 0.823 - 0.064 * max(0, z / 0.25)
      support.append(
        [
          (s * u, v, z)
          for u, v in [
            (x, -0.047),
            (x - 0.011, 0.006),
            (x - 0.008, 0.88 * y),
            (x, y),
            (mix(x, w, 0.41), y + 0.004),
            (w - 0.013, y - 0.019),
            (w, 0.35 * y),
            (w, -0.039),
          ]
        ]
      )
    sheet('Toe' + k, support, m['coat'], base, wrap=True, flip=s < 0)
    skin = []
    for t in steps(45):
      x = 0.686 * t
      skin.append(
        [
          (s * x, y + 0.008 * (1 - t * t), z - 0.041 * t * t)
          for y, z in [
            (0.126, -0.009),
            (0.142, 0.025),
            (0.155, 0.121),
            (0.159, 0.239),
            (0.155, 0.263),
            (0.146, 0.274),
            (0.12, 0.271),
            (0.115, 0.182),
            (0.112, 0.03),
          ]
        ]
      )
    sheet('Chord' + k, skin, m['coat'], base, wrap=True, flip=s > 0)
  block('SpineGlass', (0, 0.146, 0.268), (0.612, 0.039, 0.029), m['lacquer'], base, 0.01)
  for j in range(29):
    block(
      'Diode' + str(j), ((j - 14) * 0.019, 0.146, 0.284), (0.0178, 0.019, 0.006), m['stop'], base, 0.002
    )
